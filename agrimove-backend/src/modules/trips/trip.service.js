
'use strict';

const TripRepo = require('../../db/repositories/trip.repository');
const BookingRepo = require('../../db/repositories/booking.repository');
const TRRepo = require('../../db/repositories/transport_request.repository');
const DriverRepo = require('../../db/repositories/driver.repository');
const ProviderRepo = require('../../db/repositories/provider.repository');
const { pgPool } = require('../../config/postgres');

const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { assertExists } = require('../../utils/ownershipCheck');

const AuditLog = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../../constants/auditEvents.constants');

const {
  TRIP_STATUS,
  TRIP_VALID_TRANSITIONS,
} = require('../../constants/tripStatus.constants');
const {
  WORKFLOW_STAGE_TO_TRIP_STATUS,
  getDefaultWorkflowStage,
  isNextWorkflowStage,
} = require('../../constants/tripWorkflow.constants');

const { BOOKING_STATUS } = require('../../constants/bookingStatus.constants');
const { REQUEST_STATUS } = require('../../constants/requestStatus.constants');
const { ADMIN_ROLES, ROLES } = require('../../constants/roles.constants');

const logger = require('../../config/logger');
const {
  sendPushNotification,
} = require('../notifications/notification.service');

const findAgentProvider = async (userId) => {
  const provider = await ProviderRepo.findByUserId(userId);
  return provider?.verificationStatus === 'VERIFIED' && provider.isActive
    ? provider
    : null;
};

/* ─── createTrip ─────────────────────────────────────────────── */

const createTrip = async (bookingId, driverId, actor, io) => {
  if (actor.role === ROLES.AGENT) {
    const { change } = require('../bookings/agentOperations');
    const id = await change(actor, bookingId, { action: 'dispatch', driverId });
    return TripRepo.findById(id);
  }
  const booking = await BookingRepo.findById(bookingId);
  assertExists(booking, 'Booking');

  if (booking.status !== BOOKING_STATUS.CONFIRMED) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      'Only CONFIRMED bookings can be converted to a trip.'
    );
  }

  if (booking.tripId) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      'A trip already exists for this booking.'
    );
  }

  // Only the booking's logistics provider or an admin can create a trip.
  if (!ADMIN_ROLES.includes(actor.role)) {
    if (![ROLES.LOGISTICS_PROVIDER, ROLES.AGENT].includes(actor.role)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied.');
    }

    const actorProvider = actor.role === ROLES.AGENT
      ? await findAgentProvider(actor._id)
      : await ProviderRepo.findByUserId(actor._id);
    const actorProviderId = actorProvider?._id || actorProvider?.id;

    const bookingProviderId =
      typeof booking.providerId === 'object'
        ? booking.providerId._id || booking.providerId.id
        : booking.providerId;

    if (
      !actorProviderId ||
      String(actorProviderId) !== String(bookingProviderId)
    ) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied.');
    }
  }

  // Normalize IDs before using them in PostgreSQL operations.
  const farmerId =
    typeof booking.farmerId === 'object'
      ? booking.farmerId._id || booking.farmerId.id
      : booking.farmerId;

  const providerId =
    typeof booking.providerId === 'object'
      ? booking.providerId._id || booking.providerId.id
      : booking.providerId;

  const vehicleId =
    typeof booking.vehicleId === 'object'
      ? booking.vehicleId._id || booking.vehicleId.id
      : booking.vehicleId;

  const requestId =
    typeof booking.requestId === 'object'
      ? booking.requestId._id || booking.requestId.id
      : booking.requestId;

  // Validate and assign the driver, if provided.
  if (driverId) {
    const driver = await DriverRepo.findById(driverId);
    assertExists(driver, 'Driver');

    if (driver.availability !== 'AVAILABLE') {
      throw new ApiError(
        HTTP_STATUS.UNPROCESSABLE_ENTITY,
        'Driver is not available.'
      );
    }

    // Verify that the selected driver belongs to this provider.
    const driverProviderId =
      driver.providerId?._id ||
      driver.providerId?.id ||
      driver.providerId;

    if (
      driverProviderId &&
      String(driverProviderId) !== String(providerId)
    ) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'The selected driver does not belong to this provider.'
      );
    }
  }

  // Mark vehicle as IN_SERVICE.
  await pgPool.query(
    `UPDATE vehicles
     SET status = 'IN_SERVICE', updated_at = NOW()
     WHERE id = $1`,
    [String(vehicleId)]
  );

  // Create the trip.
  const trip = await TripRepo.create({
    bookingId: String(bookingId),
    requestId: String(requestId),
    vehicleId: String(vehicleId),
    driverId: driverId ? String(driverId) : null,
    providerId: String(providerId),
    farmerId: String(farmerId),
    status: TRIP_STATUS.ASSIGNED,
  });

  // Link the trip to its booking and update the transport request.
  await BookingRepo.updateById(String(bookingId), {
    tripId: trip._id || trip.id,
  });

  await TRRepo.updateById(String(requestId), {
    status: REQUEST_STATUS.IN_TRANSIT,
  });

  // Mark driver as occupied after creating the trip.
  if (driverId) {
    await DriverRepo.updateById(String(driverId), {
      availability: 'ON_TRIP',
      currentShipmentId: String(requestId),
    });
  }

  AuditLog.log({
    eventType: AUDIT_EVENTS.DRIVER_ASSIGNED,
    actorId: actor._id,
    actorRole: actor.role,
    targetId: trip._id || trip.id,
    targetModel: 'Trip',
    description: `Trip created for booking ${bookingId}`,
    ipAddress: actor._ipAddress,
  });

  // Notify assigned driver through Socket.IO and FCM.
  if (driverId) {
    try {
      const driverDoc = await DriverRepo.findById(driverId, {
        withUser: false,
      });

      const driverUserId = driverDoc?.userId;

      if (driverUserId) {
        const driverUserIdStr =
          typeof driverUserId === 'object'
            ? String(driverUserId._id || driverUserId.id)
            : String(driverUserId);

        if (io) {
          try {
            io.to(`user:${driverUserIdStr}`).emit('trip:assigned', {
              tripId: trip._id || trip.id,
              bookingId: trip.bookingId,
              requestId: trip.requestId,
              status: trip.status,
              assignedAt: trip.createdAt || new Date(),
            });
          } catch (socketErr) {
            logger.error(
              `Socket emit failed for trip:assigned: ${socketErr.message}`
            );
          }
        }

        sendPushNotification(driverUserIdStr, {
          title: 'New Trip Assigned',
          body: 'You have been assigned a new delivery trip.',
          data: {
            type: 'trip:assigned',
            tripId: String(trip._id || trip.id),
            bookingId: String(trip.bookingId),
            requestId: String(trip.requestId),
            status: 'ASSIGNED',
          },
        }).catch((err) => {
          logger.error(
            `FCM send failed for trip:assigned: ${err.message}`
          );
        });
      }
    } catch (err) {
      logger.error(
        `Trip notification preparation failed: ${err.message}`
      );
    }
  }

  return trip;
};

/* ─── updateTripStatus ───────────────────────────────────────── */

const updateTripStatus = async (tripId, newStatus, actor, notes, io, workflowStage) => {
  const trip = await TripRepo.findById(tripId);
  assertExists(trip, 'Trip');

  const allowed = TRIP_VALID_TRANSITIONS[trip.status] || [];
  const currentWorkflowStage = trip.workflowStage || getDefaultWorkflowStage(trip.status);

  if (
    !allowed.includes(newStatus) &&
    !(workflowStage && newStatus === trip.status)
  ) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Trip cannot transition from ${trip.status} to ${newStatus}.`
    );
  }

  if (workflowStage) {
    if (
      WORKFLOW_STAGE_TO_TRIP_STATUS[workflowStage] !== newStatus ||
      !isNextWorkflowStage(currentWorkflowStage, workflowStage)
    ) {
      throw new ApiError(
        HTTP_STATUS.UNPROCESSABLE_ENTITY,
        `Trip workflow cannot advance from ${currentWorkflowStage} to ${workflowStage}.`
      );
    }
  }

  /*
   * Allow admins, the assigned driver, or the logistics provider
   * who owns this trip. Verify ownership before updating.
   */
  if (!ADMIN_ROLES.includes(actor.role)) {
    if (actor.role === ROLES.DRIVER) {
      const driver = await DriverRepo.findByUserId(actor._id);
      const actorDriverId = driver?._id || driver?.id;

      if (
        !actorDriverId ||
        !trip.driverId ||
        String(actorDriverId) !== String(trip.driverId)
      ) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Only the assigned driver can update this trip.'
        );
      }
    } else if ([ROLES.LOGISTICS_PROVIDER, ROLES.AGENT].includes(actor.role)) {
      const provider = actor.role === ROLES.AGENT
        ? await findAgentProvider(actor._id)
        : await ProviderRepo.findByUserId(actor._id);
      const actorProviderId = provider?._id || provider?.id;

      if (
        !actorProviderId ||
        String(actorProviderId) !== String(trip.providerId)
      ) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Access denied.'
        );
      }
    } else {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'Only the assigned driver, provider, or admin can update trip status.'
      );
    }
  }

  const updateFields = {
    ...(newStatus !== trip.status ? { status: newStatus } : {}),
    ...(workflowStage ? { workflowStage } : {}),
  };

  if (newStatus === TRIP_STATUS.ACCEPTED && trip.status !== newStatus) {
    updateFields.acceptedAt = new Date();
  }

  if (newStatus === TRIP_STATUS.IN_PROGRESS && trip.status !== newStatus) {
    updateFields.startedAt = new Date();
  }

  if (newStatus === TRIP_STATUS.DELIVERED && trip.status !== newStatus) {
    updateFields.deliveredAt = new Date();

    if (notes) {
      updateFields.deliveryNotes = notes;
    }

    // Release vehicle.
    await pgPool.query(
      `UPDATE vehicles
       SET status = 'AVAILABLE', updated_at = NOW()
       WHERE id = $1`,
      [String(trip.vehicleId)]
    );

    // Release driver and increment completed trips.
    if (trip.driverId) {
      await DriverRepo.updateById(String(trip.driverId), {
        availability: 'AVAILABLE',
        currentShipmentId: null,
      });

      await DriverRepo.incrementTotalTrips(String(trip.driverId));
    }

    // Complete booking.
    await BookingRepo.updateById(String(trip.bookingId), {
      status: BOOKING_STATUS.COMPLETED,
      completedAt: new Date(),
    });

    // Mark transport request as delivered.
    await TRRepo.updateById(String(trip.requestId), {
      status: REQUEST_STATUS.DELIVERED,
    });
  }

  if (newStatus === TRIP_STATUS.CANCELLED && trip.status !== newStatus) {
    updateFields.cancelledAt = new Date();

    if (notes) {
      updateFields.cancellationReason = notes;
    }

    // Release vehicle.
    await pgPool.query(
      `UPDATE vehicles
       SET status = 'AVAILABLE', updated_at = NOW()
       WHERE id = $1`,
      [String(trip.vehicleId)]
    );

    // Release driver.
    if (trip.driverId) {
      await DriverRepo.updateById(String(trip.driverId), {
        availability: 'AVAILABLE',
        currentShipmentId: null,
      });
    }
  }

  const updated = Object.keys(updateFields).length > 0
    ? await TripRepo.updateById(tripId, updateFields)
    : trip;

  // Notify farmer about important status changes.
  const statusToFarmer = new Set([
    TRIP_STATUS.ACCEPTED,
    TRIP_STATUS.IN_PROGRESS,
    TRIP_STATUS.DELIVERED,
  ]);

  if (io && statusToFarmer.has(newStatus)) {
    try {
      io.to(`user:${String(trip.farmerId)}`).emit(
        'trip:status_changed',
        {
          tripId,
          status: newStatus,
          updatedAt: new Date(),
        }
      );
    } catch (socketErr) {
      logger.error(
        `Socket emit failed for trip:status_changed: ${socketErr.message}`
      );
    }
  }

  // Notify farmer through FCM.
  const fcmMessages = {
    [TRIP_STATUS.ACCEPTED]: {
      title: 'Driver Accepted Trip',
      body: 'Your driver has accepted the trip.',
    },
    [TRIP_STATUS.IN_PROGRESS]: {
      title: 'Your Delivery Is On The Way',
      body: 'Your delivery has started.',
    },
    [TRIP_STATUS.DELIVERED]: {
      title: 'Delivery Arrived',
      body: 'Your delivery has been marked as delivered.',
    },
  };

  const fcmMessage = fcmMessages[newStatus];

  if (fcmMessage) {
    sendPushNotification(String(trip.farmerId), {
      title: fcmMessage.title,
      body: fcmMessage.body,
      data: {
        type: 'trip:status_changed',
        tripId: String(tripId),
        status: newStatus,
      },
    }).catch((err) => {
      logger.error(
        `FCM send failed for trip:status_changed: ${err.message}`
      );
    });
  }

  return updated;
};

/* ─── getTripById ────────────────────────────────────────────── */

const getTripById = async (tripId, actor) => {
  const trip = await TripRepo.findById(tripId, {
    withBooking: true,
    withVehicle: true,
    withDriver: true,
    withFarmer: true,
    withRequest: true,
  });

  assertExists(trip, 'Trip');

  if (!ADMIN_ROLES.includes(actor.role)) {
    const farmerId =
      typeof trip.farmerId === 'object'
        ? trip.farmerId._id || trip.farmerId.id
        : trip.farmerId;

    const farmerMatch = String(farmerId) === String(actor._id);

    let providerMatch = false;

    if ([ROLES.LOGISTICS_PROVIDER, ROLES.AGENT].includes(actor.role)) {
      const provider = actor.role === ROLES.AGENT
        ? await findAgentProvider(actor._id)
        : await ProviderRepo.findByUserId(actor._id);
      const providerId = provider?._id || provider?.id;

      providerMatch =
        Boolean(providerId) &&
        String(providerId) === String(trip.providerId);
    }

    let driverMatch = false;

    if (actor.role === ROLES.DRIVER) {
      const driver = await DriverRepo.findByUserId(actor._id);
      const driverId = driver?._id || driver?.id;

      driverMatch =
        Boolean(driverId) &&
        String(driverId) === String(trip.driverId);
    }

    if (!farmerMatch && !providerMatch && !driverMatch) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied.');
    }
  }

  return trip;
};

/* ─── listTrips ──────────────────────────────────────────────── */

const listTrips = async (query, actor) => {
  const { page, limit, sort, order, status } = query;
  const opts = { page, limit, sort, order, status };

  if (!ADMIN_ROLES.includes(actor.role)) {
    if (actor.role === ROLES.LOGISTICS_PROVIDER) {
      const provider = await ProviderRepo.findByUserId(actor._id);
      opts.providerId = provider
        ? provider._id || provider.id
        : null;
    } else if (actor.role === ROLES.AGENT) {
      const provider = await findAgentProvider(actor._id);
      if (provider) {
        opts.providerId = provider._id || provider.id;
      } else {
        opts.farmerId = actor._id;
      }
    } else if (actor.role === ROLES.DRIVER) {
      const driver = await DriverRepo.findByUserId(actor._id);
      opts.driverId = driver
        ? driver._id || driver.id
        : null;
    } else {
      opts.farmerId = actor._id;
    }
  }

  return TripRepo.list(opts);
};

/* ─── confirmDelivery ────────────────────────────────────────── */

const confirmDelivery = async (tripId, actor, data, io) => {
  const trip = await TripRepo.findById(tripId);
  assertExists(trip, 'Trip');

  if (trip.status !== TRIP_STATUS.DELIVERED) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Delivery can only be confirmed after the trip is marked DELIVERED. Current status: ${trip.status}.`
    );
  }

  if (
    trip.deliveryIsConfirmed ||
    trip.deliveryConfirmation?.isConfirmed
  ) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      'Delivery has already been confirmed.'
    );
  }

  if (!ADMIN_ROLES.includes(actor.role)) {
    if (
      ![ROLES.FARMER, ROLES.BUYER, ROLES.AGENT].includes(actor.role) ||
      String(trip.farmerId) !== String(actor._id)
    ) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'Only the shipper who raised this request can confirm delivery.'
      );
    }
  }

  const updated = await TripRepo.updateById(tripId, {
    deliveryConfirmedBy: actor._id,
    deliveryConfirmedAt: new Date(),
    deliveryConfirmationNotes: data.notes || '',
    deliveryProofUrl: data.proofUrl || '',
    deliveryIsConfirmed: true,
  });

  AuditLog.log({
    eventType: AUDIT_EVENTS.SHIPMENT_STATUS_CHANGED,
    actorId: actor._id,
    actorRole: actor.role,
    targetId: tripId,
    targetModel: 'Trip',
    description: `Delivery confirmed by farmer ${actor._id} for trip ${tripId}`,
    ipAddress: actor._ipAddress,
  });

  // Notify logistics provider.
  if (trip.providerId) {
    try {
      const provider = await ProviderRepo.findById(
        String(trip.providerId)
      );

      const providerUserId = provider?.userId;

      if (providerUserId) {
        const providerUserIdStr =
          typeof providerUserId === 'object'
            ? String(providerUserId._id || providerUserId.id)
            : String(providerUserId);

        if (io) {
          try {
            io.to(`user:${providerUserIdStr}`).emit(
              'delivery:confirmed',
              {
                tripId,
                bookingId: trip.bookingId
                  ? String(trip.bookingId)
                  : null,
                requestId: trip.requestId
                  ? String(trip.requestId)
                  : null,
                confirmedBy: String(actor._id),
                confirmedAt: new Date(),
              }
            );
          } catch (socketErr) {
            logger.error(
              `Socket emit failed for delivery:confirmed: ${socketErr.message}`
            );
          }
        }

        sendPushNotification(providerUserIdStr, {
          title: 'Delivery Confirmed',
          body: 'The customer has confirmed delivery.',
          data: {
            type: 'delivery:confirmed',
            tripId: String(tripId),
            bookingId: trip.bookingId
              ? String(trip.bookingId)
              : '',
            requestId: trip.requestId
              ? String(trip.requestId)
              : '',
          },
        }).catch((err) => {
          logger.error(
            `FCM send failed for delivery:confirmed: ${err.message}`
          );
        });
      }
    } catch (err) {
      logger.error(
        `Delivery confirmation notification failed: ${err.message}`
      );
    }
  }

  return updated;
};

module.exports = {
  createTrip,
  updateTripStatus,
  getTripById,
  listTrips,
  confirmDelivery,
};

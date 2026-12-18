'use strict';

const BookingRepo = require('../../db/repositories/booking.repository');
const TRRepo = require('../../db/repositories/transport_request.repository');
const VehicleRepo = require('../../db/repositories/vehicle.repository');
const ProviderRepo = require('../../db/repositories/provider.repository');
const { pgPool } = require('../../config/postgres');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { assertExists } = require('../../utils/ownershipCheck');
const AuditLog = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../../constants/auditEvents.constants');
const {
  BOOKING_STATUS,
  BOOKING_VALID_TRANSITIONS,
} = require('../../constants/bookingStatus.constants');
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

// ─── createBooking ────────────────────────────────────────────────────────────

const createBooking = async (farmerId, data, actor) => {
  const {
    requestId,
    vehicleId,
    matchingMode = 'MULTIFACTOR',
  } = data;

  const [request, vehicle] = await Promise.all([
    TRRepo.findById(requestId),
    VehicleRepo.findById(vehicleId, { withProvider: true }),
  ]);

  assertExists(request, 'Transport request');
  assertExists(vehicle, 'Vehicle');

  if (String(request.requesterId) !== String(farmerId)) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      'Access denied. This is not your request.'
    );
  }

  const acceptableStatuses = [
    REQUEST_STATUS.OPEN,
    REQUEST_STATUS.MATCHED,
  ];

  if (!acceptableStatuses.includes(request.status)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Booking can only be created for OPEN or MATCHED requests. Current status: ${request.status}.`
    );
  }

  const rawProviderId =
    typeof vehicle.providerId === 'object'
      ? (vehicle.providerId._id || vehicle.providerId.id)
      : vehicle.providerId;

  const providerId = String(rawProviderId);

  const provider = await ProviderRepo.findById(providerId);
  assertExists(provider, 'Logistics provider');

  if (
    provider.verificationStatus !== 'VERIFIED' ||
    !provider.isActive
  ) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      'Selected provider is not currently verified or active.'
    );
  }

  const { rows: reservedRows } = await pgPool.query(
    `UPDATE vehicles
     SET status = 'ASSIGNED', updated_at = NOW()
     WHERE id = $1
       AND status = 'AVAILABLE'
       AND is_deleted = FALSE
     RETURNING id`,
    [vehicleId]
  );

  if (reservedRows.length === 0) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      'Vehicle is no longer available. Please select another vehicle.'
    );
  }

  const existing = await BookingRepo.existsByRequestId(requestId);

  if (existing) {
    await pgPool.query(
      `UPDATE vehicles
       SET status = 'AVAILABLE', updated_at = NOW()
       WHERE id = $1`,
      [vehicleId]
    );

    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      'A booking already exists for this transport request.'
    );
  }

  try {
    const matchResult = (request.matchingResults || []).find(
      (result) => String(result.vehicleId) === String(vehicleId)
    );

    const booking = await BookingRepo.create({
      requestId,
      farmerId,
      vehicleId,
      providerId,
      matchingScore: matchResult?.overallScore ?? null,
      scoreBreakdown: matchResult?.scoreBreakdown ?? {},
      matchingMode,
      estimatedCost: matchResult?.estimatedCost ?? null,
      status: BOOKING_STATUS.PENDING,
    });

    await TRRepo.updateById(requestId, {
      status: REQUEST_STATUS.BOOKED,
      bookingId: booking._id,
    });

    AuditLog.log({
      eventType: AUDIT_EVENTS.BOOKING_CONFIRMED,
      actorId: actor._id,
      actorRole: actor.role,
      targetId: booking._id,
      targetModel: 'Booking',
      description: `Booking created by ${actor.email} for request ${requestId} with vehicle ${vehicle.registrationNumber}`,
      metadata: {
        vehicleId,
        providerId: String(providerId),
        matchingMode,
      },
      ipAddress: actor._ipAddress,
    });

    return booking;
  } catch (err) {
    await pgPool.query(
      `UPDATE vehicles
       SET status = 'AVAILABLE', updated_at = NOW()
       WHERE id = $1`,
      [vehicleId]
    );

    throw err;
  }
};

// ─── updateBookingStatus ──────────────────────────────────────────────────────

const updateBookingStatus = async (
  bookingId,
  newStatus,
  { reason, actorId, actorRole, io }
) => {
  const booking = await BookingRepo.findById(bookingId, {
    withVehicle: false,
  });

  assertExists(booking, 'Booking');

  // actorId is a User UUID; booking.providerId is a provider-profile UUID.
  if (!ADMIN_ROLES.includes(actorRole)) {
    if (newStatus === BOOKING_STATUS.CANCELLED) {
      // Both the shipper who owns the booking and the assigned provider may cancel
      const farmerIdStr =
        typeof booking.farmerId === 'object'
          ? String(booking.farmerId._id || booking.farmerId.id)
          : String(booking.farmerId);
      const isShipper = farmerIdStr === String(actorId);

      let isProvider = false;
      if ([ROLES.LOGISTICS_PROVIDER, ROLES.AGENT].includes(actorRole)) {
        const actorProvider = actorRole === ROLES.AGENT
          ? await findAgentProvider(actorId)
          : await ProviderRepo.findByUserId(actorId);
        const providerProfileId = actorProvider?._id || actorProvider?.id;
        if (
          providerProfileId &&
          String(booking.providerId) === String(providerProfileId)
        ) {
          isProvider = true;
        }
      }

      if (!isShipper && !isProvider) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Access denied. You can only cancel your own bookings.'
        );
      }
    } else {
      // CONFIRMED and REJECTED can only be performed by the assigned provider
      if (![ROLES.LOGISTICS_PROVIDER, ROLES.AGENT].includes(actorRole)) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Access denied. Only logistics providers can confirm or reject bookings.'
        );
      }

      const actorProvider = actorRole === ROLES.AGENT
        ? await findAgentProvider(actorId)
        : await ProviderRepo.findByUserId(actorId);
      const providerProfileId = actorProvider?._id || actorProvider?.id;

      if (
        !providerProfileId ||
        String(booking.providerId) !== String(providerProfileId)
      ) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Access denied.'
        );
      }
    }
  }

  const allowed = BOOKING_VALID_TRANSITIONS[booking.status] || [];

  if (!allowed.includes(newStatus)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Booking cannot transition from ${booking.status} to ${newStatus}.`
    );
  }

  const updateFields = { status: newStatus };

  if (newStatus === BOOKING_STATUS.CONFIRMED) {
    updateFields.confirmedAt = new Date();
  }

  if (newStatus === BOOKING_STATUS.REJECTED) {
    updateFields.rejectedAt = new Date();
    updateFields.rejectionReason = reason || '';

    await pgPool.query(
      `UPDATE vehicles
       SET status = 'AVAILABLE', updated_at = NOW()
       WHERE id = $1`,
      [booking.vehicleId]
    );

    await TRRepo.updateById(booking.requestId, {
      status: REQUEST_STATUS.OPEN,
      bookingId: null,
    });
  }

  if (newStatus === BOOKING_STATUS.CANCELLED) {
    updateFields.cancelledAt = new Date();
    updateFields.cancellationReason = reason || '';

    await pgPool.query(
      `UPDATE vehicles
       SET status = 'AVAILABLE', updated_at = NOW()
       WHERE id = $1`,
      [booking.vehicleId]
    );

    await TRRepo.updateById(booking.requestId, {
      status: REQUEST_STATUS.OPEN,
      bookingId: null,
    });
  }

  const updated = await BookingRepo.updateById(
    bookingId,
    updateFields
  );

  const BOOKING_EVENTS = {
    [BOOKING_STATUS.CONFIRMED]: 'booking:confirmed',
    [BOOKING_STATUS.REJECTED]: 'booking:rejected',
    [BOOKING_STATUS.CANCELLED]: 'booking:cancelled',
  };

  const eventName = BOOKING_EVENTS[newStatus];

  if (io && eventName) {
    try {
      io.to(`user:${String(booking.farmerId)}`).emit(eventName, {
        bookingId: String(booking._id),
        requestId: String(booking.requestId),
        status: newStatus,
        reason: reason || null,
        updatedAt: new Date(),
      });
    } catch (socketErr) {
      logger.error(
        `Socket emit failed for booking ${bookingId} (${newStatus}): ${socketErr.message}`
      );
    }
  }

  const FCM_MESSAGES = {
    [BOOKING_STATUS.CONFIRMED]: {
      title: 'Booking Confirmed',
      body: 'Your transport booking has been confirmed.',
    },
    [BOOKING_STATUS.REJECTED]: {
      title: 'Booking Rejected',
      body: `Your transport booking was rejected.${reason ? ` Reason: ${reason}` : ''}`,
    },
    [BOOKING_STATUS.CANCELLED]: {
      title: 'Booking Cancelled',
      body: 'Your transport booking has been cancelled.',
    },
  };

  const fcmMsg = FCM_MESSAGES[newStatus];

  if (fcmMsg) {
    sendPushNotification(String(booking.farmerId), {
      title: fcmMsg.title,
      body: fcmMsg.body,
      data: {
        type: eventName || `booking:${newStatus.toLowerCase()}`,
        bookingId: String(booking._id),
        requestId: String(booking.requestId),
        status: newStatus,
        ...(reason ? { reason } : {}),
      },
    }).catch((err) => {
      logger.error(
        `FCM send failed for booking ${bookingId} (${newStatus}): ${err.message}`
      );
    });
  }

  return updated;
};

// ─── getBookingById ───────────────────────────────────────────────────────────

const getBookingById = async (bookingId, actor) => {
  const booking = await BookingRepo.findById(bookingId, {
    withRequest: true,
    withVehicle: true,
    withProvider: true,
    withFarmer: true,
  });

  assertExists(booking, 'Booking');

  if (!ADMIN_ROLES.includes(actor.role)) {
    const farmerIdStr =
      typeof booking.farmerId === 'object'
        ? String(booking.farmerId._id || booking.farmerId.id)
        : String(booking.farmerId);

    const providerIdStr =
      typeof booking.providerId === 'object'
        ? String(booking.providerId._id || booking.providerId.id)
        : String(booking.providerId);

    let isAuthorized = farmerIdStr === String(actor._id);

    if ([ROLES.LOGISTICS_PROVIDER, ROLES.AGENT].includes(actor.role)) {
      const provider = actor.role === ROLES.AGENT
        ? await findAgentProvider(actor._id)
        : await ProviderRepo.findByUserId(actor._id);
      const providerProfileId = provider?._id || provider?.id;

      if (
        providerProfileId &&
        providerIdStr === String(providerProfileId)
      ) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'Access denied.'
      );
    }
  }

  return booking;
};

// ─── listBookings ─────────────────────────────────────────────────────────────

const listBookings = async (query, actor) => {
  const { page, limit, sort, order, status } = query;

  const opts = {
    page,
    limit,
    sort,
    order,
    status,
  };

  if (!ADMIN_ROLES.includes(actor.role)) {
    if (actor.role === ROLES.LOGISTICS_PROVIDER) {
      const provider = await ProviderRepo.findByUserId(actor._id);

      if (!provider) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Logistics provider profile not found.'
        );
      }

      opts.providerId = provider._id || provider.id;
    } else if (actor.role === ROLES.AGENT) {
      const provider = await findAgentProvider(actor._id);
      if (provider) {
        opts.providerId = provider._id || provider.id;
      } else {
        opts.farmerId = actor._id;
      }
    } else {
      opts.farmerId = actor._id;
    }
  }

  return BookingRepo.list(opts);
};

module.exports = {
  createBooking,
  updateBookingStatus,
  getBookingById,
  listBookings,
};
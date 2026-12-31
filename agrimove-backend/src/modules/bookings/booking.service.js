'use strict';

const BookingRepo = require('../../db/repositories/booking.repository');
const TRRepo = require('../../db/repositories/transport_request.repository');
const ProviderRepo = require('../../db/repositories/provider.repository');
const { pgPool } = require('../../config/postgres');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { assertExists } = require('../../utils/ownershipCheck');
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

const createBooking = async () => {
  throw new ApiError(
    HTTP_STATUS.CONFLICT,
    'Direct booking is disabled. A booking is created when the Farmer accepts a quotation.'
  );
};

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

  if (booking.tripId && newStatus === BOOKING_STATUS.CANCELLED)
    throw new ApiError(409, 'Cannot cancel a dispatched booking.');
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

    const farmerIdStr = typeof booking.farmerId === 'object'
      ? String(booking.farmerId._id || booking.farmerId.id)
      : String(booking.farmerId);
    const cancelledByFarmer = String(actorId) === farmerIdStr;
    await TRRepo.updateById(booking.requestId, cancelledByFarmer
      ? { status: REQUEST_STATUS.CANCELLED, cancellationReason: reason || 'Cancelled by farmer', bookingId: null }
      : { status: REQUEST_STATUS.OPEN, bookingId: null });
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

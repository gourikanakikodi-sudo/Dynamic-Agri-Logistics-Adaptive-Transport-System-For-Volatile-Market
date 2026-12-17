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
const { sendPushNotification } = require('../notifications/notification.service');
const DynamicPricing = require('../../services/dynamicPricingService');

// ─── createBooking ────────────────────────────────────────────────────────────

/**
 * Create a booking as a single atomic PostgreSQL transaction.
 *
 * All four mutations run inside one BEGIN/COMMIT block:
 *   1. SELECT … FOR UPDATE locks the vehicle row (prevents concurrent reservations)
 *   2. Conditional UPDATE flips vehicle status AVAILABLE → ASSIGNED
 *   3. INSERT into bookings
 *   4. UPDATE transport_requests status → BOOKED
 *
 * On any failure the transaction is rolled back, leaving the vehicle AVAILABLE
 * and the request untouched.  The DB-level partial unique index on trips
 * (migration 020) provides a second guard against one vehicle on two active trips.
 */
const createBooking = async (farmerId, data, actor) => {
  const {
    requestId,
    vehicleId,
    matchingMode = 'MULTIFACTOR',
  } = data;

  // ── Pre-flight checks (outside transaction — read-only, no locks yet) ───────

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

  const acceptableStatuses = [REQUEST_STATUS.OPEN, REQUEST_STATUS.MATCHED];
  // A BOOKED request is, by definition, a request that already has a booking.
  // Answer with 409 Conflict (duplicate resource) before the generic status
  // gate below can mask it as a 422 validation failure. The in-transaction
  // duplicate-booking check remains as the race-safe backstop when two
  // bookings race while the request is still OPEN.
  if (request.status === REQUEST_STATUS.BOOKED) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      'A booking already exists for this transport request.'
    );
  }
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

  if (provider.verificationStatus !== 'VERIFIED' || !provider.isActive) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      'Selected provider is not currently verified or active.'
    );
  }

  // ── Atomic transaction ───────────────────────────────────────────────────────

  const client = await pgPool.connect();
  let booking;

  try {
    await client.query('BEGIN');

    // 1. Lock the vehicle row and attempt reservation inside the transaction.
    //    reserveForBooking does SELECT ... FOR UPDATE then conditional UPDATE.
    //    Returns null if status ≠ AVAILABLE (another concurrent request won the race).
    const reserved = await VehicleRepo.reserveForBooking(vehicleId, client);
    if (!reserved) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Vehicle is no longer available. Please select another vehicle.'
      );
    }

    // 2. Guard against a duplicate booking for the same transport request.
    //    Done inside the transaction so the check and insert are atomic.
    const { rows: existRows } = await client.query(
      'SELECT 1 FROM bookings WHERE request_id = $1 LIMIT 1',
      [requestId]
    );
    if (existRows.length > 0) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'A booking already exists for this transport request.'
      );
    }

    // 3. Insert the booking with its adaptive-pricing audit trail (Phase 5):
    //    base rate-table cost, market multiplier, full breakdown JSON.
    const matchResult = (request.matchingResults || []).find(
      (r) => String(r.vehicleId) === String(vehicleId)
    );
    const pricingCtx = await DynamicPricing.buildPricingContext(request);

    booking = await BookingRepo.create(
      {
        requestId,
        farmerId,
        vehicleId,
        providerId,
        matchingScore:   matchResult?.overallScore   ?? null,
        scoreBreakdown:  matchResult?.scoreBreakdown ?? {},
        matchingMode,
        estimatedCost:   matchResult?.estimatedCost ?? null,
        basePrice:       matchResult?.estimatedCostBase ?? matchResult?.estimatedCost ?? null,
        dynamicMultiplier: pricingCtx.totalMultiplier,
        pricingBreakdown:  pricingCtx,
        status:          BOOKING_STATUS.PENDING,
      },
      client  // pass the transaction client
    );

    // 4. Mark the transport request as BOOKED.
    await TRRepo.updateById(
      requestId,
      { status: REQUEST_STATUS.BOOKED, bookingId: booking._id },
      client  // same transaction
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  // ── Post-commit side-effects (audit log — non-critical) ──────────────────────

  AuditLog.log({
    eventType:   AUDIT_EVENTS.BOOKING_CONFIRMED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    booking._id,
    targetModel: 'Booking',
    description: `Booking created by ${actor.email} for request ${requestId} with vehicle ${vehicle.registrationNumber}`,
    metadata: {
      vehicleId,
      providerId,
      matchingMode,
    },
    ipAddress: actor._ipAddress,
  });

  return booking;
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
      if (actorRole === ROLES.LOGISTICS_PROVIDER) {
        const actorProvider = await ProviderRepo.findByUserId(actorId);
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
      if (actorRole !== ROLES.LOGISTICS_PROVIDER) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Access denied. Only logistics providers can confirm or reject bookings.'
        );
      }

      const actorProvider = await ProviderRepo.findByUserId(actorId);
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
  }

  if (newStatus === BOOKING_STATUS.CANCELLED) {
    updateFields.cancelledAt = new Date();
    updateFields.cancellationReason = reason || '';
  }

  // ── Atomic status transition ────────────────────────────────────────────────
  // Vehicle release, transport-request reopen and the booking's own status
  // update run inside ONE PostgreSQL transaction on a single client, with the
  // booking row locked (SELECT ... FOR UPDATE) and the status transition
  // revalidated from the locked row so a concurrent confirm/reject/cancel
  // cannot interleave. Any failure rolls every mutation back together.
  // Socket emits and FCM pushes remain strictly AFTER COMMIT.
  const client = await pgPool.connect();
  let updated;

  try {
    await client.query('BEGIN');

    const { rows: lockedRows } = await client.query(
      'SELECT status FROM bookings WHERE id = $1 FOR UPDATE',
      [bookingId]
    );
    if (!lockedRows[0]) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Booking not found.');
    }

    const lockedAllowed = BOOKING_VALID_TRANSITIONS[lockedRows[0].status] || [];
    if (!lockedAllowed.includes(newStatus)) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Booking was concurrently updated — transition from ${lockedRows[0].status} to ${newStatus} aborted.`
      );
    }

    if (
      newStatus === BOOKING_STATUS.REJECTED ||
      newStatus === BOOKING_STATUS.CANCELLED
    ) {
      await VehicleRepo.releaseFromBooking(booking.vehicleId, client);

      await TRRepo.updateById(
        booking.requestId,
        {
          status: REQUEST_STATUS.OPEN,
          bookingId: null,
        },
        client
      );
    }

    updated = await BookingRepo.updateById(bookingId, updateFields, client);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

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

    if (actor.role === ROLES.LOGISTICS_PROVIDER) {
      const provider = await ProviderRepo.findByUserId(actor._id);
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
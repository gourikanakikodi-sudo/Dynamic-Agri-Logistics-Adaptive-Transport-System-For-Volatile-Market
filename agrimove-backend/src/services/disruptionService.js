'use strict';

/**
 * DisruptionService — Adaptive re-matching on disruption (Phase 6)
 *
 * When a trip is disrupted (vehicle breakdown, vehicle pulled out of service,
 * excessive delay, or the assigned driver cancelling), this service finds the
 * next best vehicle with the existing multi-factor matching engine, reassigns
 * the booking to it inside one PostgreSQL transaction, and notifies the
 * farmer, the new provider and the new driver through Socket.IO + push.
 *
 * Entry points:
 *   reportDisruption(tripId, payload, actor)  — POST /trips/:id/report-disruption
 *   listReassignmentOptions(tripId, actor)   — GET  /trips/:id/reassignment-options
 *   attemptReassignment(tripCore, cause)     — internal hook (vehicle status change)
 *
 * Failure is never silent: every dead-end writes a TRIP_REASSIGNMENT_FAILED
 * audit row alongside the TRIP_DISRUPTION_REPORTED row, and the HTTP caller
 * receives a 409 explaining that no feasible replacement exists.
 */

const TripRepo     = require('../db/repositories/trip.repository');
const BookingRepo  = require('../db/repositories/booking.repository');
const TRRepo       = require('../db/repositories/transport_request.repository');
const VehicleRepo  = require('../db/repositories/vehicle.repository');
const DriverRepo   = require('../db/repositories/driver.repository');
const ProviderRepo = require('../db/repositories/provider.repository');
const CropRepo     = require('../db/repositories/crop.repository');
const { pgPool }   = require('../config/postgres');
const { getIO }    = require('../config/socket');
const ApiError     = require('../utils/ApiError');
const { HTTP_STATUS } = require('../constants/httpStatus.constants');
const AuditLog     = require('../modules/auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../constants/auditEvents.constants');
const { TRIP_STATUS }   = require('../constants/tripStatus.constants');
const { ADMIN_ROLES, ROLES } = require('../constants/roles.constants');
const { sendPushNotification } = require('../modules/notifications/notification.service');
const { matchVehicles } = require('../modules/matching/matching.service');
const logger = require('../config/logger');

// ─── Constants ────────────────────────────────────────────────────────────────

const DISRUPTION_TYPES = Object.freeze({
  BREAKDOWN:         'BREAKDOWN',
  VEHICLE_UNAVAILABLE: 'VEHICLE_UNAVAILABLE',
  DELAY:             'DELAY',
  DRIVER_CANCELLED:  'DRIVER_CANCELLED',
});

const ACTIVE_TRIP_STATUSES = Object.freeze([
  TRIP_STATUS.ASSIGNED,
  TRIP_STATUS.ACCEPTED,
  TRIP_STATUS.IN_PROGRESS,
]);

// Statuses applied to the OLD vehicle when it leaves the trip.
const OLD_VEHICLE_STATUS = Object.freeze({
  BREAKDOWN:           'MAINTENANCE',
  VEHICLE_UNAVAILABLE: 'MAINTENANCE',
  DELAY:               'AVAILABLE',
  DRIVER_CANCELLED:    'AVAILABLE',
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

const idOf = (v) => {
  if (v === null || v === undefined) { return null; }
  if (typeof v === 'object') { return v._id || v.id || null; }
  return v;
};

const safeEmit = (room, event, payload) => {
  try {
    const io = getIO();
    if (io) { io.to(room).emit(event, payload); }
  } catch (err) {
    logger.debug(`Socket emit to ${room} failed: ${err.message}`);
  }
};

const safePush = (userId, notification) => {
  if (!userId) { return; }
  sendPushNotification(String(userId), notification).catch((err) => {
    logger.error(`FCM send failed (${notification.title}): ${err.message}`);
  });
};

/**
 * Enrich a transport request for the matching engine and shrink its delivery
 * window to the time actually remaining — a delayed trip must only be handed
 * to vehicles that can still make the original deadline.
 */
const buildEffectiveRequest = async (request) => {
  let cropInfo = null;
  const cropId = idOf(request.cropId);
  if (cropId) {
    try { cropInfo = await CropRepo.findById(cropId); } catch (_) { cropInfo = null; }
  }

  return {
    ...request,
    cropInfo,
    // Feasibility measured from NOW so delay eats into the remaining window
    requestedPickupTime: new Date().toISOString(),
  };
};

/** Stakeholder RBAC: admin, trip farmer, trip provider, or the assigned driver. */
const assertCanManageTrip = async (trip, actor) => {
  if (ADMIN_ROLES.includes(actor.role)) { return; }

  if (String(idOf(trip.farmerId)) === String(actor._id)) { return; }

  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await ProviderRepo.findByUserId(actor._id);
    const providerId = idOf(provider);
    if (providerId && String(idOf(trip.providerId)) === String(providerId)) { return; }
  }

  if (actor.role === ROLES.DRIVER) {
    const driver = await DriverRepo.findByUserId(actor._id);
    const driverId = idOf(driver);
    if (driverId && String(idOf(trip.driverId)) === String(driverId)) { return; }
  }

  throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. You are not a stakeholder of this trip.');
};

/** Loads trip + booking + request triple for a trip id. */
const loadTripContext = async (tripId) => {
  const trip = await TripRepo.findById(tripId, { withVehicle: true, withFarmer: true });
  if (!trip) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Trip not found.');
  }

  const booking = await BookingRepo.findById(String(idOf(trip.bookingId)));
  const request = await TRRepo.findById(String(idOf(trip.requestId)));
  if (!request) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Transport request for trip not found.');
  }

  return { trip, booking, request };
};

/** Matching-engine candidates for the trip's request, minus the current vehicle. */
const findReplacements = async (request, currentVehicleId) => {
  const effectiveRequest = await buildEffectiveRequest(request);
  const results = await matchVehicles(effectiveRequest, 'MULTIFACTOR');
  return results.filter((r) => String(r.vehicleId) !== String(currentVehicleId));
};

// ─── Reassignment transaction ────────────────────────────────────────────────

/**
 * Atomically move an active trip (and its booking) onto a replacement vehicle.
 *
 * Transaction steps:
 *   1. BEGIN; lock the trip row FOR UPDATE and re-check it is still active
 *   2. Lock the booking row FOR UPDATE
 *   3. Reserve the replacement vehicle (SELECT … FOR UPDATE + status flip)
 *   4. Pick the replacement driver (assigned driver of the new vehicle, else
 *      the provider's most recently updated AVAILABLE driver)
 *   5. Flip the OLD vehicle to its disruption-appropriate status
 *   6. Update trips.vehicle_id / provider_id / driver_id
 *   7. Update bookings.vehicle_id / provider_id + dynamic price estimate
 *   8. Swap driver occupancy (old driver released, new driver ON_TRIP)
 *   9. COMMIT — then notify farmer, new provider, new driver; audit TRIP_REASSIGNED
 *
 * @param {object} tripCore  — trip-shaped object (id, bookingId, requestId,
 *                              vehicleId, driverId, providerId, farmerId)
 * @param {object} cause     — { type: DISRUPTION_TYPES key, reason }
 */
const attemptReassignment = async (tripCore, cause) => {
  const { trip, request } = await loadTripContext(String(idOf(tripCore.id) || tripCore._id));

  if (!ACTIVE_TRIP_STATUSES.includes(trip.status)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Trip can no longer be reassigned. Current status: ${trip.status}.`
    );
  }

  const currentVehicleId = String(idOf(tripCore.vehicleId) || trip.vehicleId);
  const replacements = await findReplacements(request, currentVehicleId);
  const best = replacements[0] || null;

  if (!best) {
    AuditLog.log({
      eventType:   AUDIT_EVENTS.TRIP_REASSIGNMENT_FAILED,
      targetId:    String(idOf(tripCore.id) || trip._id),
      targetModel: 'Trip',
      description: `No replacement vehicle available for disrupted trip ${String(idOf(tripCore.id) || trip._id)}`,
      metadata:    { cause: cause?.type || 'DISRUPTION', reason: cause?.reason || null },
    });
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      'No replacement vehicle is currently available for this trip. The trip keeps its current assignment.'
    );
  }

  const newVehicleId = String(best.vehicleId);
  const newProviderId = String(best.providerId);
  const tripIdStr     = String(idOf(tripCore.id) || trip._id);
  const bookingIdStr  = String(idOf(trip.bookingId));
  const oldDriverId   = idOf(tripCore.driverId) ? String(idOf(tripCore.driverId)) : null;
  const oldStatusForVehicle = OLD_VEHICLE_STATUS[cause?.type] || 'AVAILABLE';

  const client = await pgPool.connect();
  let newDriverId = null;
  let newDriverUserId = null;

  try {
    await client.query('BEGIN');

    // 1. Lock + revalidate the trip row
    const { rows: lockedTrips } = await client.query(
      `SELECT id, status FROM trips WHERE id = $1 FOR UPDATE`,
      [tripIdStr]
    );
    if (!lockedTrips[0] || !ACTIVE_TRIP_STATUSES.includes(lockedTrips[0].status)) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'Trip was concurrently updated — reassignment aborted.');
    }

    // 2. Lock the booking row
    await client.query('SELECT id FROM bookings WHERE id = $1 FOR UPDATE', [bookingIdStr]);

    // 3. Reserve the replacement vehicle inside this transaction
    const reserved = await VehicleRepo.reserveForBooking(newVehicleId, client);
    if (!reserved) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'Replacement vehicle was taken by another trip mid-reassignment.');
    }

    // 4. Choose the replacement driver: the vehicle's assigned driver when
    //    available, else the provider's freshest AVAILABLE driver with GPS/state.
    const { rows: driverRows } = await client.query(
      `SELECT d.id, d.user_id
         FROM drivers d
        WHERE d.provider_id = $1
          AND d.availability = 'AVAILABLE'
          AND d.is_active = TRUE
          AND d.is_deleted = FALSE
        ORDER BY (d.assigned_vehicle_id = $2::uuid) DESC,
                 d.current_location_updated_at DESC NULLS LAST
        LIMIT 1`,
      [newProviderId, newVehicleId]
    );
    if (driverRows[0]) {
      newDriverId    = String(driverRows[0].id);
      newDriverUserId = driverRows[0].user_id ? String(driverRows[0].user_id) : null;
    }

    // 5. Old vehicle leaves service or returns to the pool
    await client.query(
      `UPDATE vehicles SET status = $2, updated_at = NOW() WHERE id = $1`,
      [currentVehicleId, oldStatusForVehicle]
    );

    // 6. Repoint the trip
    await client.query(
      `UPDATE trips
          SET vehicle_id = $2, provider_id = $3, driver_id = $4, updated_at = NOW()
        WHERE id = $1`,
      [tripIdStr, newVehicleId, newProviderId, newDriverId]
    );

    // 7. Repoint the booking and refresh its dynamic price estimate
    await client.query(
      `UPDATE bookings
          SET vehicle_id = $2,
              provider_id = $3,
              estimated_cost = COALESCE($4::numeric, estimated_cost),
              base_price     = COALESCE($5::numeric, base_price),
              dynamic_multiplier = COALESCE($6::numeric, dynamic_multiplier),
              updated_at = NOW()
        WHERE id = $1`,
      [
        bookingIdStr,
        newVehicleId,
        newProviderId,
        best.estimatedCost ?? null,
        best.estimatedCostBase ?? null,
        best.dynamicMultiplier ?? null,
      ]
    );

    // 8. Driver occupancy swap
    if (oldDriverId) {
      await client.query(
        `UPDATE drivers SET availability = 'AVAILABLE', current_shipment_id = NULL, updated_at = NOW()
          WHERE id = $1`,
        [oldDriverId]
      );
    }
    if (newDriverId) {
      await client.query(
        `UPDATE drivers SET availability = 'ON_TRIP', current_shipment_id = $2, updated_at = NOW()
          WHERE id = $1`,
        [newDriverId, String(idOf(trip.requestId))]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    AuditLog.log({
      eventType:   AUDIT_EVENTS.TRIP_REASSIGNMENT_FAILED,
      targetId:    tripIdStr,
      targetModel: 'Trip',
      description: `Reassignment transaction failed for trip ${tripIdStr}: ${err.message}`,
      metadata:    { cause: cause?.type || 'DISRUPTION', reason: cause?.reason || null },
    });
    throw err;
  } finally {
    client.release();
  }

  // ── Post-commit: audit + notifications (farmer, new provider, new driver) ──

  AuditLog.log({
    eventType:   AUDIT_EVENTS.TRIP_REASSIGNED,
    targetId:    tripIdStr,
    targetModel: 'Trip',
    description: `Trip ${tripIdStr} reassigned from vehicle ${currentVehicleId} to vehicle ${newVehicleId}`,
    metadata: {
      cause:            cause?.type || 'DISRUPTION',
      reason:           cause?.reason || null,
      previousVehicleId: currentVehicleId,
      newVehicleId,
      previousProviderId: String(idOf(tripCore.providerId) || trip.providerId),
      newProviderId,
      newDriverId,
      newEstimatedCost: best.estimatedCost ?? null,
      dynamicMultiplier: best.dynamicMultiplier ?? null,
    },
  });

  const reassignPayload = {
    tripId:      tripIdStr,
    bookingId:   bookingIdStr,
    requestId:   String(idOf(trip.requestId)),
    newVehicleId,
    newProviderId,
    newProviderName: best.companyName || null,
    newVehicleType:  best.vehicleType || null,
    reason:      cause?.reason || null,
    cause:       cause?.type || 'DISRUPTION',
    reassignedAt: new Date(),
  };

  // Farmer / shipper
  const farmerId = String(idOf(trip.farmerId));
  safeEmit(`user:${farmerId}`, 'trip:reassigned', reassignPayload);
  safePush(farmerId, {
    title: 'Trip Reassigned',
    body: `Your delivery was disrupted. A replacement vehicle from ${best.companyName || 'a new provider'} has taken over the trip.`,
    data: { type: 'trip:reassigned', tripId: tripIdStr, newVehicleId },
  });

  // New provider
  try {
    const newProvider = await ProviderRepo.findById(newProviderId, { withUser: true });
    const providerUserId = idOf(newProvider?.userId);
    if (providerUserId) {
      safeEmit(`user:${String(providerUserId)}`, 'trip:reassigned', reassignPayload);
      safePush(providerUserId, {
        title: 'Trip Assigned To Your Fleet',
        body: 'A disrupted delivery trip has been reassigned to one of your vehicles.',
        data: { type: 'trip:reassigned', tripId: tripIdStr, vehicleId: newVehicleId },
      });
    }
  } catch (err) {
    logger.debug(`Provider notify skipped: ${err.message}`);
  }

  // New driver
  if (newDriverUserId) {
    safeEmit(`user:${newDriverUserId}`, 'trip:assigned', {
      tripId:     tripIdStr,
      bookingId:  bookingIdStr,
      requestId:  String(idOf(trip.requestId)),
      status:     trip.status,
      assignedAt: new Date(),
      reassigned: true,
    });
    safePush(newDriverUserId, {
      title: 'New Trip Assigned',
      body: 'You have been assigned a delivery trip (reassignment).',
      data:  { type: 'trip:assigned', tripId: tripIdStr },
    });
  }

  const updatedTrip = await TripRepo.findById(tripIdStr, { withVehicle: true });

  return {
    trip: updatedTrip,
    reassigned: true,
    replacement: {
      vehicleId:       newVehicleId,
      vehicleType:     best.vehicleType,
      registrationNumber: best.registrationNumber,
      providerId:      newProviderId,
      companyName:     best.companyName,
      driverId:        newDriverId,
      overallScore:    best.overallScore,
      estimatedCost:   best.estimatedCost,
      estimatedDistanceKm: best.estimatedDistanceKm,
      distanceSource: best.distanceSource,
      dynamicMultiplier: best.dynamicMultiplier,
    },
    oldVehicleStatus: oldStatusForVehicle,
  };
};

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * POST /trips/:id/report-disruption
 *
 * Records the disruption (always audited) and, when autoReassign is true,
 * attempts an immediate reassignment through the matching engine.
 */
const reportDisruption = async (tripId, payload, actor) => {
  const { trip } = await loadTripContext(tripId);
  await assertCanManageTrip(trip, actor);

  if (!ACTIVE_TRIP_STATUSES.includes(trip.status)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Disruptions can only be reported for active trips. Current status: ${trip.status}.`
    );
  }

  const { type, reason, delayMinutes, autoReassign = true } = payload;

  AuditLog.log({
    eventType:   AUDIT_EVENTS.TRIP_DISRUPTION_REPORTED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    String(idOf(trip._id)),
    targetModel: 'Trip',
    description: `Disruption (${type}) reported for trip ${String(idOf(trip._id))} by ${actor.email}`,
    metadata: { type, reason: reason || null, delayMinutes: delayMinutes ?? null, autoReassign },
    ipAddress: actor._ipAddress,
  });

  // Farmer is told immediately, before reassignment is resolved.
  const farmerId = String(idOf(trip.farmerId));
  safeEmit(`user:${farmerId}`, 'trip:disruption', {
    tripId: String(idOf(trip._id)),
    type,
    reason: reason || null,
    delayMinutes: delayMinutes ?? null,
    reportedAt: new Date(),
  });
  safePush(farmerId, {
    title: 'Delivery Disruption Reported',
    body: `Your delivery trip hit a disruption (${type.replace(/_/g, ' ').toLowerCase()}). We are working on a replacement.`,
    data: { type: 'trip:disruption', tripId: String(idOf(trip._id)) },
  });

  // A delay that already exhausts the delivery window cannot be re-served by
  // any vehicle — the matching engine's feasibility check enforces this, and a
  // failed attempt is audited rather than swallowed.
  if (!autoReassign) {
    return { trip, reassigned: false, note: 'Auto-reassignment disabled for this report.' };
  }

  const result = await attemptReassignment(trip, { type, reason: reason || (delayMinutes ? `Delayed by ${delayMinutes} minutes` : null) });

  return {
    trip: result.trip,
    reassigned: result.reassigned,
    replacement: result.replacement,
    oldVehicleStatus: result.oldVehicleStatus,
    disruption: { type, reason: reason || null, delayMinutes: delayMinutes ?? null },
  };
};

/**
 * GET /trips/:id/reassignment-options
 * Preview the ranked replacement candidates for a disrupted trip.
 */
const listReassignmentOptions = async (tripId, actor) => {
  const { trip, request } = await loadTripContext(tripId);
  await assertCanManageTrip(trip, actor);

  const currentVehicleId = String(idOf(trip.vehicleId));
  const options = await findReplacements(request, currentVehicleId);

  return {
    tripId: String(idOf(trip._id) || trip.id),
    currentVehicleId,
    options,
    optionCount: options.length,
  };
};

module.exports = {
  DISRUPTION_TYPES,
  ACTIVE_TRIP_STATUSES,
  reportDisruption,
  listReassignmentOptions,
  attemptReassignment,
};

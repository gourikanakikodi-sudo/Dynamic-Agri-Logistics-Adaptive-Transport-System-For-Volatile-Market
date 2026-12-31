'use strict';

/**
 * Tracking Service — PostgreSQL Authoritative Persistence (Phase 2C)
 *
 * All tracking operations persist to PostgreSQL `tracking_events` table.
 * Socket.IO real-time emission to stakeholders (Farmer, Logistics Provider, Driver).
 * Driver location synchronization & route distance / deviation alerts.
 */

const TrackingEventRepo = require('../../db/repositories/tracking_event.repository');
const TripRepo          = require('../../db/repositories/trip.repository');
const DriverRepo        = require('../../db/repositories/driver.repository');
const ProviderRepo      = require('../../db/repositories/provider.repository');
const TRRepo            = require('../../db/repositories/transport_request.repository');
const { pgPool }        = require('../../config/postgres');
const ApiError          = require('../../utils/ApiError');
const { HTTP_STATUS }   = require('../../constants/httpStatus.constants');
const {
  assertExists,
  assertOwnership,
  assertValidTransition,
} = require('../../utils/ownershipCheck');
const AuditLog          = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS }  = require('../../constants/auditEvents.constants');
const {
  TRACKING_VALID_TRANSITIONS,
} = require('../../constants/trackingStatus.constants');
const { ROLES, ADMIN_ROLES } = require('../../constants/roles.constants');
const { TRIP_STATUS }   = require('../../constants/tripStatus.constants');
const { haversineKm }   = require('../matching/scoring/distanceScore');
const { sendPushNotification } = require('../notifications/notification.service');
const logger            = require('../../config/logger');

// ─── helpers ──────────────────────────────────────────────────────────────────

/** Normalise a value that may be a UUID string, object with _id/id, or already string. */
const str = (v) => {
  if (!v) { return null; }
  if (typeof v === 'object') { return String(v._id || v.id || ''); }
  return String(v);
};

/**
 * Broadcast tracking events over Socket.IO to trip stakeholders.
 * Uses secure room pattern: user:{userId}.
 */
const broadcastTrackingEvent = async (trip, event, io, eventName = 'tracking:event') => {
  if (!io) { return; }
  try {
    const payload = {
      tripId: str(trip._id || trip.id),
      event,
      updatedAt: new Date().toISOString(),
    };

    // 1. Farmer room
    if (trip.farmerId) {
      io.to(`user:${str(trip.farmerId)}`).emit(eventName, payload);
    }

    // 2. Logistics Provider user room
    if (trip.providerId) {
      const { rows: lpRows } = await pgPool.query(
        'SELECT user_id FROM logistics_providers WHERE id = $1 LIMIT 1',
        [str(trip.providerId)]
      );
      if (lpRows[0]?.user_id) {
        io.to(`user:${lpRows[0].user_id}`).emit(eventName, payload);
      }
    }

    // 3. Driver user room
    if (trip.driverId) {
      const driver = await DriverRepo.findById(str(trip.driverId), { withUser: false });
      if (driver?.userId) {
        io.to(`user:${str(driver.userId)}`).emit(eventName, payload);
      }
    }
  } catch (socketErr) {
    logger.error(`Socket broadcast failed for ${eventName}: ${socketErr.message}`);
  }
};

/**
 * Verify actor is a stakeholder of the given trip (PostgreSQL).
 * Returns the trip so callers don't need to re-fetch.
 */
async function _requireTripAccess(tripId, actor) {
  const trip = await TripRepo.findById(tripId);
  assertExists(trip, 'Trip');

  if (ADMIN_ROLES.includes(actor.role)) { return trip; }

  // Request owner
  if (str(trip.farmerId) === str(actor._id)) { return trip; }

  if (actor.role === ROLES.AGENT) {
    const lp = await ProviderRepo.findByUserId(actor._id);
    if (lp?.isActive && lp.verificationStatus === 'VERIFIED' &&
        str(trip.providerId) === str(lp._id || lp.id)) { return trip; }
  }
  // Logistics Provider
  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const lp = await ProviderRepo.findByUserId(actor._id);
    if (lp && str(trip.providerId) === str(lp._id)) { return trip; }
  }

  // Driver — compare Driver profile ID, not User ID
  if (actor.role === ROLES.DRIVER) {
    const driverDoc = await DriverRepo.findByUserId(actor._id);
    if (driverDoc && trip.driverId && str(trip.driverId) === str(driverDoc._id)) { return trip; }
  }

  throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. You are not a stakeholder of this trip.');
}

/**
 * Verify actor can CREATE a tracking event for the trip.
 */
async function _requireTrackingWriteAccess(trip, actor) {
  if (ADMIN_ROLES.includes(actor.role)) { return; }

  const trackableStatuses = [TRIP_STATUS.ACCEPTED, TRIP_STATUS.IN_PROGRESS];
  if (!trackableStatuses.includes(trip.status)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Tracking events can only be added to ACCEPTED or IN_PROGRESS trips. Current trip status: ${trip.status}.`
    );
  }

  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const lp = await ProviderRepo.findByUserId(actor._id);
    if (!lp || str(trip.providerId) !== str(lp._id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. This trip does not belong to your provider profile.');
    }
    return;
  }

  if (actor.role === ROLES.DRIVER) {
    const driverDoc = await DriverRepo.findByUserId(actor._id);
    if (!driverDoc || !trip.driverId || str(trip.driverId) !== str(driverDoc._id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. You are not the driver assigned to this trip.');
    }
    return;
  }

  throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Only the assigned driver, logistics provider, or admin may add tracking events.');
}

// ─── createTrackingEvent ─────────────────────────────────────────────────────

const createTrackingEvent = async (data, actor, io) => {
  const trip = await TripRepo.findById(data.tripId);
  assertExists(trip, 'Trip');

  if (data.eventType === 'DELIVERED') throw new ApiError(422, 'Use the driver delivery form.');
  await _requireTrackingWriteAccess(trip, actor);

  const lastEvent = await TrackingEventRepo.findLatestByTripId(data.tripId);

  if (lastEvent) {
    assertValidTransition(lastEvent.eventType, data.eventType, TRACKING_VALID_TRANSITIONS, 'TrackingEvent');
  }

  // Persist to PostgreSQL tracking_events table
  const event = await TrackingEventRepo.create({
    tripId:     str(trip._id || trip.id),
    bookingId:  trip.bookingId  ? str(trip.bookingId)  : undefined,
    requestId:  trip.requestId  ? str(trip.requestId)  : undefined,
    farmerId:   trip.farmerId   ? str(trip.farmerId)   : undefined,
    providerId: trip.providerId ? str(trip.providerId) : undefined,
    eventType:  data.eventType,
    location:   data.location   || undefined,
    notes:      data.notes      || '',
    occurredAt: data.occurredAt ? new Date(data.occurredAt) : new Date(),
    recordedBy: actor._id,
  });

  // GPS workflow: synchronize driver's currentLocation if coordinates provided
  if (data.location?.latitude !== null && data.location?.latitude !== undefined && data.location?.longitude !== null && data.location?.longitude !== undefined) {
    try {
      let driverIdToUpdate = null;
      if (actor.role === ROLES.DRIVER) {
        const driverDoc = await DriverRepo.findByUserId(actor._id);
        if (driverDoc) { driverIdToUpdate = str(driverDoc._id); }
      } else if (trip.driverId) {
        driverIdToUpdate = str(trip.driverId);
      }

      if (driverIdToUpdate) {
        await DriverRepo.updateById(driverIdToUpdate, {
          currentLocationLng:       data.location.longitude,
          currentLocationLat:       data.location.latitude,
          currentLocationUpdatedAt: new Date(),
        });

        // Broadcast driver:location_updated via Socket.IO
        if (io) {
          const locPayload = {
            tripId:    str(trip._id || trip.id),
            driverId:  driverIdToUpdate,
            latitude:  data.location.latitude,
            longitude: data.location.longitude,
            updatedAt: new Date().toISOString(),
          };
          if (trip.farmerId) {
            io.to(`user:${str(trip.farmerId)}`).emit('driver:location_updated', locPayload);
          }
          if (trip.providerId) {
            const { rows: lpRows } = await pgPool.query(
              'SELECT user_id FROM logistics_providers WHERE id = $1 LIMIT 1',
              [str(trip.providerId)]
            );
            if (lpRows[0]?.user_id) {
              io.to(`user:${lpRows[0].user_id}`).emit('driver:location_updated', locPayload);
            }
          }
        }
      }
    } catch (driverSyncErr) {
      logger.error(`Driver location sync on tracking event error: ${driverSyncErr.message}`);
    }
  }

  // Real-time broadcast: tracking:event to trip stakeholders
  if (io) {
    await broadcastTrackingEvent(trip, event, io, 'tracking:event');
  }

  // Alerts & Notifications: Handle Exception / Delay events
  if (data.eventType === 'EXCEPTION' || /delay|deviation|accident|breakdown/i.test(data.notes || '')) {
    try {
      const alertBody = data.notes && data.notes.trim().length > 0
        ? data.notes
        : 'An exception/delay was reported for your shipment.';

      if (trip.farmerId) {
        sendPushNotification(str(trip.farmerId), {
          title: 'Shipment Alert: Exception / Delay',
          body: alertBody,
          data: {
            type:      'tracking:alert',
            tripId:    str(trip._id || trip.id),
            eventType: data.eventType,
          },
        }).catch((err) => logger.error(`FCM alert error: ${err.message}`));
      }
    } catch (alertErr) {
      logger.error(`Exception alert processing failed: ${alertErr.message}`);
    }
  }

  // Proximity detection: If destination coordinates are available, check proximity
  if (data.location?.latitude !== null && data.location?.latitude !== undefined && data.location?.longitude !== null && data.location?.longitude !== undefined && trip.requestId) {
    try {
      const tr = await TRRepo.findById(str(trip.requestId));
      if (tr?.destinationLocation?.coordinates?.length === 2) {
        const [destLng, destLat] = tr.destinationLocation.coordinates;
        const remainingKm = haversineKm(data.location.latitude, data.location.longitude, destLat, destLng);
        if (remainingKm <= 5 && data.eventType === 'IN_TRANSIT' && io) {
          io.to(`user:${str(trip.farmerId)}`).emit('tracking:near_destination', {
            tripId:      str(trip._id || trip.id),
            remainingKm: parseFloat(remainingKm.toFixed(1)),
            updatedAt:   new Date().toISOString(),
          });
        }
      }
    } catch (_err) {
      // Proximity check is non-critical enhancement; ignore calculation errors
    }
  }

  AuditLog.log({
    eventType:   AUDIT_EVENTS.TRACKING_EVENT_CREATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    event._id || event.id,
    targetModel: 'TrackingEvent',
    description: `Tracking event [${data.eventType}] created for trip ${str(trip._id || trip.id)} by ${actor.email}`,
    metadata:    { tripId: str(trip._id || trip.id), eventType: data.eventType },
    ipAddress:   actor._ipAddress,
  });

  return event;
};

// ─── getTrackingEventById ────────────────────────────────────────────────────

const getTrackingEventById = async (eventId, actor) => {
  const event = await TrackingEventRepo.findById(eventId);
  assertExists(event, 'Tracking event');

  if (!ADMIN_ROLES.includes(actor.role)) {
    const trip = await TripRepo.findById(str(event.tripId));
    if (!trip) { throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied.'); }

    let canAccess = str(trip.farmerId) === str(actor._id);

    if (!canAccess && actor.role === ROLES.LOGISTICS_PROVIDER) {
      const lp = await ProviderRepo.findByUserId(actor._id);
      if (lp && str(trip.providerId) === str(lp._id)) { canAccess = true; }
    }

    if (!canAccess && actor.role === ROLES.DRIVER) {
      const driverDoc = await DriverRepo.findByUserId(actor._id);
      if (driverDoc && trip.driverId && str(trip.driverId) === str(driverDoc._id)) { canAccess = true; }
    }

    if (!canAccess) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. You are not a stakeholder of this trip.');
    }
  }

  return event;
};

// ─── listTrackingEvents ──────────────────────────────────────────────────────

const listTrackingEvents = async (query, actor) => {
  const { page, limit, sort, order, tripId, farmerId, providerId, eventType } = query;
  const filter = {};

  if (!ADMIN_ROLES.includes(actor.role)) {
    if (actor.role === ROLES.LOGISTICS_PROVIDER) {
      const lp = await ProviderRepo.findByUserId(actor._id);
      if (!lp) {
        return {
          data: [],
          pagination: { currentPage: 1, totalPages: 0, totalRecords: 0, limit: limit || 10, hasNextPage: false, hasPrevPage: false },
        };
      }
      filter.providerId = str(lp._id);
    } else if (actor.role === ROLES.DRIVER) {
      const driverDoc = await DriverRepo.findByUserId(actor._id);
      if (!driverDoc) {
        return {
          data: [],
          pagination: { currentPage: 1, totalPages: 0, totalRecords: 0, limit: limit || 10, hasNextPage: false, hasPrevPage: false },
        };
      }
      const { rows } = await pgPool.query(
        'SELECT id FROM trips WHERE driver_id = $1',
        [str(driverDoc._id)]
      );
      const driverTripIds = rows.map((r) => r.id);
      if (driverTripIds.length === 0) {
        return {
          data: [],
          pagination: { currentPage: 1, totalPages: 0, totalRecords: 0, limit: limit || 10, hasNextPage: false, hasPrevPage: false },
        };
      }
      filter.tripId = driverTripIds;
    } else {
      filter.farmerId = str(actor._id);
    }
  }

  if (tripId)    { filter.tripId    = tripId; }
  if (eventType) { filter.eventType = eventType; }
  if (farmerId && ADMIN_ROLES.includes(actor.role))   { filter.farmerId   = farmerId; }
  if (providerId && ADMIN_ROLES.includes(actor.role)) { filter.providerId = providerId; }

  return TrackingEventRepo.list(filter, {
    page,
    limit,
    sort: sort || 'created_at',
    order: order || 'desc',
  });
};

// ─── getTrackingForTrip ──────────────────────────────────────────────────────

const getTrackingForTrip = async (tripId, query, actor) => {
  await _requireTripAccess(tripId, actor);
  const { page, limit, order } = query;
  return TrackingEventRepo.list({ tripId }, {
    page,
    limit,
    sort: 'created_at',
    order: order || 'asc',
  });
};

// ─── getLatestTrackingForTrip ────────────────────────────────────────────────

const getLatestTrackingForTrip = async (tripId, actor) => {
  const trip = await _requireTripAccess(tripId, actor);

  const event = await TrackingEventRepo.findLatestByTripId(tripId);

  // Driver current GPS from PostgreSQL
  let driverLocation = null;
  if (trip?.driverId) {
    const driverDoc = await DriverRepo.findById(str(trip.driverId));
    if (driverDoc?.currentLocation) {
      driverLocation = driverDoc.currentLocation;
    }
  }

  return { latestEvent: event || null, driverLocation };
};

// ─── updateTrackingEvent ─────────────────────────────────────────────────────

const updateTrackingEvent = async (eventId, updates, actor, io) => {
  const event = await TrackingEventRepo.findById(eventId);
  assertExists(event, 'Tracking event');

  if (!ADMIN_ROLES.includes(actor.role)) {
    assertOwnership(event.recordedBy, actor._id, 'Tracking event');
  }

  const updated = await TrackingEventRepo.update(eventId, updates);

  AuditLog.log({
    eventType:   AUDIT_EVENTS.TRACKING_EVENT_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    updated._id || updated.id,
    targetModel: 'TrackingEvent',
    description: `Tracking event ${updated._id || updated.id} updated by ${actor.email}`,
    ipAddress:   actor._ipAddress,
  });

  if (io) {
    const trip = await TripRepo.findById(str(updated.tripId));
    if (trip) {
      await broadcastTrackingEvent(trip, updated, io, 'tracking:event_updated');
    }
  }

  return updated;
};

module.exports = {
  createTrackingEvent,
  getTrackingEventById,
  listTrackingEvents,
  getTrackingForTrip,
  getLatestTrackingForTrip,
  updateTrackingEvent,
};

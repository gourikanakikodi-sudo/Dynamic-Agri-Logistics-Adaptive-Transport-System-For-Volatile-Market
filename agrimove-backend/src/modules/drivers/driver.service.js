'use strict';

/**
 * Driver Service — PostgreSQL implementation (Step 5D)
 *
 * All Mongoose Driver + LogisticsProvider model calls replaced with repositories.
 * The Mongoose models are NOT imported here for driver/provider operations.
 *
 * IMPORTANT: updateLocation() still queries the MongoDB Trip model to find the
 * active trip for Socket.IO broadcasting — Trip is NOT yet migrated and remains
 * on MongoDB. That cross-boundary query is marked clearly below.
 */

const DriverRepo   = require('../../db/repositories/driver.repository');
const ProviderRepo = require('../../db/repositories/provider.repository');
const DriverInvitationRepo = require('../../db/repositories/driverInvitation.repository');
const ApiError     = require('../../utils/ApiError');

// Normalise IDs that may be UUID strings or objects with _id/id
const str = (v) => {
  if (!v) {return null;}
  if (typeof v === 'object') {return String(v._id || v.id || '');}
  return String(v);
};
const { HTTP_STATUS }  = require('../../constants/httpStatus.constants');
const logger           = require('../../config/logger');
const { assertExists } = require('../../utils/ownershipCheck');
const { uploadToCloudinary, deleteFromCloudinary, UPLOAD_FOLDERS } = require('../../utils/uploadToCloudinary');
const AuditLogService  = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../../constants/auditEvents.constants');
const { ROLES }        = require('../../constants/roles.constants');

// ─── createDriver ─────────────────────────────────────────────────────────────

const createDriver = async (actorUserId, data, actor) => {
  const provider = await ProviderRepo.findByUserId(actorUserId);
  if (!provider) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'You must have a verified logistics provider profile to add drivers.');
  }
  if (provider.verificationStatus !== 'VERIFIED' || !provider.isActive) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Your provider profile must be verified before adding drivers.');
  }

  const invitation = await DriverInvitationRepo.create({
    userId: data.userId,
    providerId: provider._id,
    invitedByUserId: actorUserId,
    employeeId: data.employeeId,
    licenseNumber: data.licenseNumber,
    licenseType: data.licenseType,
    licenseExpiry: new Date(data.licenseExpiry),
  });
  if (!invitation) {
    throw new ApiError(HTTP_STATUS.CONFLICT,
      'This Driver account is inactive, unverified, already linked, or has a pending fleet invitation.');
  }

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.DRIVER_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    invitation.id,
    targetModel: 'DriverProviderInvitation',
    description: `Driver fleet invitation sent by provider ${provider.companyName}`,
    metadata:    { licenseType: invitation.license_type, providerId: provider._id },
    ipAddress:   actor._ipAddress,
    userAgent:   actor._userAgent,
  });

  return invitation;
};

const findEligibleDriver = async (actorUserId, phone) => {
  const provider = await ProviderRepo.findByUserId(actorUserId);
  if (!provider || provider.verificationStatus !== 'VERIFIED' || !provider.isActive) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN,
      'An active, verified logistics provider profile is required to search for Drivers.');
  }
  return DriverInvitationRepo.findEligibleUserByPhone(phone);
};

const listMyProviderInvitations = async (driverUserId) =>
  DriverInvitationRepo.listPendingForDriver(driverUserId);

const respondToProviderInvitation = async (driverUserId, invitationId, accept) =>
  DriverInvitationRepo.respond({ invitationId, driverUserId, accept });

// ─── getMyProfile ─────────────────────────────────────────────────────────────

const getMyProfile = async (actorUserId) => {
  const driver = await DriverRepo.findByUserId(actorUserId, {
    withUser: true, withProvider: true, withVehicle: true,
  });
  if (!driver) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      'No driver profile found for your account. Contact your logistics provider to set up your profile.'
    );
  }
  return driver;
};

// ─── getDriverById ────────────────────────────────────────────────────────────

const getDriverById = async (driverId, requestingUser) => {
  const driver = await DriverRepo.findById(driverId, {
    withUser: true, withProvider: true, withVehicle: true,
  });
  assertExists(driver, 'Driver');

  if (requestingUser.role === ROLES.DRIVER) {
    if (str(driver.userId) !== str(requestingUser._id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'You can only view your own driver profile.');
    }
  } else if ([ROLES.AGENT, ROLES.LOGISTICS_PROVIDER].includes(requestingUser.role)) {
    const provider = await ProviderRepo.findByUserId(requestingUser._id);
    if (!provider || provider.verificationStatus !== 'VERIFIED' || !provider.isActive) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'An active, verified provider profile is required.');
    }
    if (str(driver.providerId) !== str(provider._id || provider.id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. Driver does not belong to your provider profile.');
    }
  } else if (![ROLES.ADMIN, ROLES.SUPER_ADMIN].includes(requestingUser.role)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'You are not allowed to view this driver profile.');
  }

  return driver;
};

// ─── listDrivers ──────────────────────────────────────────────────────────────

const listDrivers = async (query, requestingUser) => {
  const { page, limit, sort, order, availability, verificationStatus, providerId: qProviderId, search } = query;

  let resolvedProviderId = null;

  if (requestingUser.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await ProviderRepo.findByUserId(requestingUser._id);
    if (!provider) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Provider profile not found.');
    }
    resolvedProviderId = provider._id;
  } else if (qProviderId) {
    resolvedProviderId = qProviderId;
  }

  return DriverRepo.list({
    page, limit, sort, order,
    providerId:         resolvedProviderId,
    availability,
    verificationStatus,
    search,
  });
};

// ─── getMyDrivers ─────────────────────────────────────────────────────────────

const getMyDrivers = async (actorUserId, query) => {
  const provider = await ProviderRepo.findByUserId(actorUserId);
  assertExists(provider, 'Provider profile');
  if (provider.verificationStatus !== 'VERIFIED' || !provider.isActive) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      'Your provider profile must be verified and active before viewing its drivers.'
    );
  }

  const { page = 1, limit = 20, availability } = query;

  return DriverRepo.list({
    page, limit,
    sort:       'created_at',
    order:      'desc',
    providerId: provider._id,
    availability,
  });
};

// ─── updateDriver ─────────────────────────────────────────────────────────────

const updateDriver = async (driverId, updates, actor) => {
  const driver = await DriverRepo.findById(driverId);
  assertExists(driver, 'Driver');

  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await ProviderRepo.findByUserId(actor._id);
    assertExists(provider, 'Provider profile');
    if (driver.providerId?.id !== provider._id && driver.providerId !== provider._id) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. Driver does not belong to your provider profile.');
    }
  }

  const fields = { ...updates };
  if (fields.licenseExpiry) {
    fields.licenseExpiry = new Date(fields.licenseExpiry);
  }

  const updated = await DriverRepo.updateById(driverId, fields);

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.DRIVER_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    driverId,
    targetModel: 'Driver',
    description: `Driver ${driver.licenseNumber} profile updated`,
    metadata:    { updatedFields: Object.keys(updates) },
  });

  return updated;
};

// ─── updateAvailability ───────────────────────────────────────────────────────

const updateAvailability = async (driverId, availability, actor) => {
  const driver = await DriverRepo.findById(driverId);
  assertExists(driver, 'Driver');

  if (actor.role === ROLES.DRIVER) {
    const linkedDriver = await DriverRepo.findByUserId(actor._id);
    if (!linkedDriver || linkedDriver._id !== driverId) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'You can only update your own availability.');
    }
  } else if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await ProviderRepo.findByUserId(actor._id);
    assertExists(provider, 'Provider profile');
    const driverProviderId = typeof driver.providerId === 'object' ? driver.providerId._id || driver.providerId.id : driver.providerId;
    if (String(driverProviderId) !== String(provider._id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. Driver does not belong to your provider profile.');
    }
  }

  const updated = await DriverRepo.updateById(driverId, { availability });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.DRIVER_STATUS_CHANGED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    driverId,
    targetModel: 'Driver',
    description: `Driver ${driver.licenseNumber} availability set to ${availability}`,
    metadata:    { availability },
  });

  return updated;
};

// ─── updateLocation ───────────────────────────────────────────────────────────

const updateLocation = async (driverId, { longitude, latitude }, actor, io) => {
  // Only the authenticated driver can update their own location
  const linkedDriver = await DriverRepo.findByUserId(actor._id);
  if (!linkedDriver || linkedDriver._id !== driverId) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'You can only update your own location.');
  }

  const updated = await DriverRepo.updateById(driverId, {
    currentLocationLng:       longitude,
    currentLocationLat:       latitude,
    currentLocationUpdatedAt: new Date(),
  });
  assertExists(updated, 'Driver');

  // ── Socket.IO: broadcast to active trip stakeholders ─────────────────────
  // Trip is now in PostgreSQL — query directly via pgPool.
  if (io) {
    try {
      const { pgPool: pool } = require('../../config/postgres');
      const { TRIP_STATUS } = require('../../constants/tripStatus.constants');

      const { rows: tripRows } = await pool.query(
        `SELECT id, farmer_id, provider_id FROM trips
         WHERE driver_id = $1 AND status = $2 LIMIT 1`,
        [str(linkedDriver._id), TRIP_STATUS.IN_PROGRESS]
      );

      if (tripRows.length > 0) {
        const activeTrip = tripRows[0];
        const payload = {
          tripId:    activeTrip.id,
          driverId,
          latitude,
          longitude,
          updatedAt: new Date().toISOString(),
        };

        // Notify farmer
        io.to(`user:${activeTrip.farmer_id}`).emit('driver:location_updated', payload);

        // Notify LP user — look up LP.userId from PG
        if (activeTrip.provider_id) {
          const lpRows = await pool.query(
            'SELECT user_id FROM logistics_providers WHERE id = $1 LIMIT 1',
            [activeTrip.provider_id]
          );
          if (lpRows.rows[0]?.user_id) {
            io.to(`user:${lpRows.rows[0].user_id}`).emit('driver:location_updated', payload);
          }
        }
      }
    } catch (socketErr) {
      logger.error(`Socket emit failed for driver:location_updated (driver ${driverId}): ${socketErr.message}`);
    }
  }

  return updated;
};

// ─── uploadLicenseDoc ─────────────────────────────────────────────────────────

const uploadLicenseDoc = async (driverId, fileBuffer, actor) => {
  assertExists(fileBuffer, 'License document file');

  const driver = await DriverRepo.findById(driverId);
  assertExists(driver, 'Driver');

  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await ProviderRepo.findByUserId(actor._id);
    assertExists(provider, 'Provider profile');
    const driverProviderId = typeof driver.providerId === 'object' ? driver.providerId._id || driver.providerId.id : driver.providerId;
    if (String(driverProviderId) !== String(provider._id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. Driver does not belong to your provider profile.');
    }
  }

  const oldPublicId = driver.licenseDoc?.publicId;
  const { url, publicId } = await uploadToCloudinary(fileBuffer, UPLOAD_FOLDERS.DRIVER_LICENSE);

  const updated = await DriverRepo.updateById(driverId, {
    licenseDocUrl:      url,
    licenseDocPublicId: publicId,
  });

  if (oldPublicId) {
    deleteFromCloudinary(oldPublicId, 'raw').catch((err) => {
      logger.warn(`Failed to delete old license doc: ${err.message}`);
    });
  }

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.DRIVER_LICENSE_UPLOADED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    driverId,
    targetModel: 'Driver',
    description: `License document uploaded for driver ${driver.licenseNumber}`,
    ipAddress:   actor._ipAddress,
  });

  return updated;
};

// ─── deleteDriver ─────────────────────────────────────────────────────────────

const deleteDriver = async (driverId, actor) => {
  const driver = await DriverRepo.findById(driverId);
  assertExists(driver, 'Driver');

  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await ProviderRepo.findByUserId(actor._id);
    assertExists(provider, 'Provider profile');
    const driverProviderId = typeof driver.providerId === 'object' ? driver.providerId._id || driver.providerId.id : driver.providerId;
    if (String(driverProviderId) !== String(provider._id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. Driver does not belong to your provider profile.');
    }
  }

  if (driver.availability === 'ON_TRIP') {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Cannot remove a driver who is currently on a trip.');
  }

  await DriverRepo.updateById(driverId, {
    isDeleted:    true,
    deletedAt:    new Date(),
    isActive:     false,
    availability: 'OFF_DUTY',
  });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.DRIVER_REMOVED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    driverId,
    targetModel: 'Driver',
    description: `Driver ${driver.licenseNumber} removed from roster`,
    ipAddress:   actor._ipAddress,
    userAgent:   actor._userAgent,
  });
};

// ─── getAvailableDrivers ──────────────────────────────────────────────────────

const getAvailableDrivers = async (actorUserId) => {
  const provider = await ProviderRepo.findByUserId(actorUserId);
  assertExists(provider, 'Provider profile');
  return DriverRepo.findAvailableByProvider(provider._id);
};

module.exports = {
  createDriver,
  findEligibleDriver,
  listMyProviderInvitations,
  respondToProviderInvitation,
  getDriverById,
  getMyProfile,
  listDrivers,
  getMyDrivers,
  updateDriver,
  updateAvailability,
  updateLocation,
  uploadLicenseDoc,
  deleteDriver,
  getAvailableDrivers,
};

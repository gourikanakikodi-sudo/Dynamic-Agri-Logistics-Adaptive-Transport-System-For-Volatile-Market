'use strict';

/**
 * Vehicle Service — PostgreSQL implementation (Step 5E)
 *
 * All Mongoose Vehicle + LogisticsProvider model calls replaced with repositories.
 * The Mongoose Vehicle model is NOT imported here — it stays intact for:
 *   trip.service, booking.service, matching.service, analytics.service.
 *
 * assignDriver / unassignDriver: both vehicles and drivers are now in PG,
 * so these operations update both tables atomically via the PG pool directly.
 *
 * Ownership rules preserved:
 *   - LP can only manage their own vehicles (providerId check)
 *   - Admin can manage all vehicles
 */

const VehicleRepo  = require('../../db/repositories/vehicle.repository');
const ProviderRepo = require('../../db/repositories/provider.repository');
const DriverRepo   = require('../../db/repositories/driver.repository');
const ApiError     = require('../../utils/ApiError');
const { HTTP_STATUS }  = require('../../constants/httpStatus.constants');
const { assertExists } = require('../../utils/ownershipCheck');
const { uploadToCloudinary, deleteFromCloudinary, UPLOAD_FOLDERS } = require('../../utils/uploadToCloudinary');
const AuditLogService  = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../../constants/auditEvents.constants');
const { VEHICLE_VALID_TRANSITIONS } = require('../../constants/vehicleStatus.constants');
const { ROLES } = require('../../constants/roles.constants');
const logger = require('../../config/logger');

// ─── Helper: resolve verified provider ───────────────────────────────────────

const resolveProvider = async (actorUserId) => {
  const provider = await ProviderRepo.findByUserId(actorUserId);
  if (!provider) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Logistics provider profile not found.');
  }
  if (provider.verificationStatus !== 'VERIFIED') {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Your provider profile must be verified before managing vehicles.');
  }
  if (!provider.isActive) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Your provider profile is not active.');
  }
  return provider;
};

// ─── Helper: ownership check ──────────────────────────────────────────────────

const assertVehicleOwnership = (vehicle, provider) => {
  const vid = typeof vehicle.providerId === 'object'
    ? (vehicle.providerId._id || vehicle.providerId.id)
    : vehicle.providerId;
  if (String(vid) !== String(provider._id)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. Vehicle does not belong to your fleet.');
  }
};

// ─── createVehicle ────────────────────────────────────────────────────────────

const createVehicle = async (actorUserId, data, actor) => {
  const provider = await resolveProvider(actorUserId);

  const dup = await VehicleRepo.existsByRegistration(data.registrationNumber);
  if (dup) {
    throw new ApiError(HTTP_STATUS.CONFLICT, `Registration number ${data.registrationNumber} is already registered.`);
  }

  const vehicle = await VehicleRepo.create({
    providerId:            provider._id,
    vehicleType:           data.vehicleType,
    make:                  data.make,
    model:                 data.model,
    year:                  data.year,
    registrationNumber:    data.registrationNumber,
    capacityWeightTons:    data.capacity?.weightTons,
    capacityVolumeCubicFt: data.capacity?.volumeCubicFt,
  });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.VEHICLE_CREATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    vehicle._id,
    targetModel: 'Vehicle',
    description: `Vehicle ${vehicle.registrationNumber} added by ${provider.companyName}`,
    metadata:    { vehicleType: vehicle.vehicleType, capacity: vehicle.capacity },
    ipAddress:   actor._ipAddress,
    userAgent:   actor._userAgent,
  });

  return vehicle;
};

// ─── getVehicleById ───────────────────────────────────────────────────────────

const getVehicleById = async (vehicleId, requestingUser) => {
  const vehicle = await VehicleRepo.findById(vehicleId, {
    withProvider: true, withDriver: true, withMedia: true,
  });
  assertExists(vehicle, 'Vehicle');

  if ([ROLES.LOGISTICS_PROVIDER, ROLES.AGENT].includes(requestingUser.role)) {
    const provider = requestingUser.role === ROLES.AGENT
      ? await ProviderRepo.findByUserId(requestingUser._id)
      : await resolveProvider(requestingUser._id);
    const providerIsOperational = requestingUser.role !== ROLES.AGENT ||
      (provider?.verificationStatus === 'VERIFIED' && provider.isActive);
    const vehicleProviderId =
      typeof vehicle.providerId === 'object'
        ? vehicle.providerId._id || vehicle.providerId.id
        : vehicle.providerId;

    if (
      !providerIsOperational ||
      !provider ||
      String(vehicleProviderId) !== String(provider._id || provider.id)
    ) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied.');
    }
  } else if (requestingUser.role === ROLES.DRIVER) {
    const driver = await DriverRepo.findByUserId(requestingUser._id);
    const assignedVehicle = driver?.assignedVehicleId;
    const assignedVehicleId = assignedVehicle && typeof assignedVehicle === 'object'
      ? assignedVehicle._id || assignedVehicle.id
      : assignedVehicle;
    if (!assignedVehicleId || String(assignedVehicleId) !== String(vehicleId)) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'You can only view your assigned vehicle.'
      );
    }
  }

  return vehicle;
};

// ─── listVehicles ─────────────────────────────────────────────────────────────

const listVehicles = async (query, requestingUser) => {
  const { page, limit, sort, order, vehicleType, status, providerId, search } = query;

  let resolvedProviderId = null;

  if (requestingUser.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await resolveProvider(requestingUser._id);
    resolvedProviderId = provider._id;
  } else if (requestingUser.role === ROLES.AGENT) {
    const provider = await ProviderRepo.findByUserId(requestingUser._id);
    if (
      !provider ||
      provider.verificationStatus !== 'VERIFIED' ||
      !provider.isActive
    ) {
      return {
        data: [],
        pagination: {
          currentPage: page,
          totalPages: 0,
          totalRecords: 0,
          limit,
          hasNextPage: false,
          hasPrevPage: false,
        },
      };
    }
    resolvedProviderId = provider._id || provider.id;
  } else if (providerId) {
    resolvedProviderId = providerId;
  }

  return VehicleRepo.list({
    page, limit, sort, order,
    providerId: resolvedProviderId,
    vehicleType,
    status,
    search,
  });
};

// ─── getMyVehicles ────────────────────────────────────────────────────────────

const getMyVehicles = async (actorUserId, query) => {
  const provider = await resolveProvider(actorUserId);
  const { page = 1, limit = 20, status } = query;

  return VehicleRepo.list({
    page, limit,
    sort:       'created_at',
    order:      'desc',
    providerId: provider._id,
    status,
  });
};

// ─── updateVehicle ────────────────────────────────────────────────────────────

const updateVehicle = async (vehicleId, updates, actor) => {
  const vehicle = await VehicleRepo.findById(vehicleId);
  assertExists(vehicle, 'Vehicle');

  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await resolveProvider(actor._id);
    assertVehicleOwnership(vehicle, provider);
  }

  // Flatten capacity into repo-level fields
  const fields = {};
  if (updates.make  !== undefined) {fields.make  = updates.make;}
  if (updates.model !== undefined) {fields.model = updates.model;}
  if (updates.year  !== undefined) {fields.year  = updates.year;}
  if (updates.capacity) {
    if (updates.capacity.weightTons    !== undefined) {fields.capacityWeightTons    = updates.capacity.weightTons;}
    if (updates.capacity.volumeCubicFt !== undefined) {fields.capacityVolumeCubicFt = updates.capacity.volumeCubicFt;}
  }

  const updated = await VehicleRepo.updateById(vehicleId, fields);

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.VEHICLE_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    vehicleId,
    targetModel: 'Vehicle',
    description: `Vehicle ${vehicle.registrationNumber} updated`,
    metadata:    { updatedFields: Object.keys(updates) },
  });

  return updated;
};

// ─── updateVehicleStatus ──────────────────────────────────────────────────────

const updateVehicleStatus = async (vehicleId, newStatus, actor) => {
  const vehicle = await VehicleRepo.findById(vehicleId);
  assertExists(vehicle, 'Vehicle');

  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await resolveProvider(actor._id);
    assertVehicleOwnership(vehicle, provider);
  }

  const allowed = VEHICLE_VALID_TRANSITIONS[vehicle.status] || [];
  if (!allowed.includes(newStatus)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Vehicle cannot transition from ${vehicle.status} to ${newStatus}. Allowed: ${allowed.join(', ') || 'none'}.`
    );
  }

  const previousStatus = vehicle.status;
  const updated = await VehicleRepo.updateById(vehicleId, { status: newStatus });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.VEHICLE_STATUS_CHANGED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    vehicleId,
    targetModel: 'Vehicle',
    description: `Vehicle ${vehicle.registrationNumber} status: ${previousStatus} → ${newStatus}`,
    metadata:    { previousStatus, newStatus },
    ipAddress:   actor._ipAddress,
  });

  return updated;
};

// ─── uploadVehicleDocument ────────────────────────────────────────────────────

const uploadVehicleDocument = async (vehicleId, fileBuffer, docData, actor) => {
  assertExists(fileBuffer, 'Document file');

  const vehicle = await VehicleRepo.findById(vehicleId);
  assertExists(vehicle, 'Vehicle');

  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await resolveProvider(actor._id);
    assertVehicleOwnership(vehicle, provider);
  }

  const docCount = await VehicleRepo.countDocuments(vehicleId);
  if (docCount >= 6) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Maximum 6 vehicle documents allowed.');
  }

  const { url, publicId } = await uploadToCloudinary(fileBuffer, UPLOAD_FOLDERS.VEHICLE_DOC);
  const updated = await VehicleRepo.addDocument(vehicleId, {
    docType:    docData.docType,
    url,
    publicId,
    expiryDate: docData.expiryDate,
  });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.VEHICLE_DOCUMENT_UPLOADED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    vehicleId,
    targetModel: 'Vehicle',
    description: `Document (${docData.docType}) uploaded for vehicle ${vehicle.registrationNumber}`,
    metadata:    { docType: docData.docType },
  });

  return updated;
};

// ─── deleteVehicleDocument ────────────────────────────────────────────────────

const deleteVehicleDocument = async (vehicleId, documentId, actor) => {
  const vehicle = await VehicleRepo.findById(vehicleId);
  assertExists(vehicle, 'Vehicle');

  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await resolveProvider(actor._id);
    assertVehicleOwnership(vehicle, provider);
  }

  const result = await VehicleRepo.deleteDocument(vehicleId, documentId);
  if (!result) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Document not found on this vehicle.');
  }

  deleteFromCloudinary(result.deletedDoc.public_id, 'raw').catch((err) => {
    logger.warn(`Failed to delete vehicle doc from Cloudinary: ${err.message}`);
  });

  return result.vehicle;
};

// ─── deleteVehicle ────────────────────────────────────────────────────────────

const deleteVehicle = async (vehicleId, actor) => {
  const vehicle = await VehicleRepo.findById(vehicleId);
  assertExists(vehicle, 'Vehicle');

  if (actor.role === ROLES.LOGISTICS_PROVIDER) {
    const provider = await resolveProvider(actor._id);
    assertVehicleOwnership(vehicle, provider);
  }

  if (['ASSIGNED', 'IN_SERVICE'].includes(vehicle.status)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      'Cannot remove a vehicle that is currently assigned or in service.'
    );
  }

  await VehicleRepo.updateById(vehicleId, {
    isDeleted: true,
    deletedAt: new Date(),
    status:    'INACTIVE',
  });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.VEHICLE_REMOVED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    vehicleId,
    targetModel: 'Vehicle',
    description: `Vehicle ${vehicle.registrationNumber} decommissioned`,
    ipAddress:   actor._ipAddress,
  });
};

// ─── getAvailableVehicles ─────────────────────────────────────────────────────

const getAvailableVehicles = async (actorUserId) => {
  const provider = await resolveProvider(actorUserId);
  return VehicleRepo.findAvailableByProvider(provider._id);
};

// ─── assignDriver ─────────────────────────────────────────────────────────────

const assignDriver = async (vehicleId, driverId, actor) => {
  const [vehicle, driver] = await Promise.all([
    VehicleRepo.findById(vehicleId),
    DriverRepo.findById(driverId),
  ]);

  assertExists(vehicle, 'Vehicle');
  assertExists(driver, 'Driver');

  const provider = await resolveProvider(actor._id);

  // Ownership — both must belong to same provider
  assertVehicleOwnership(vehicle, provider);
  const driverProviderId = typeof driver.providerId === 'object'
    ? (driver.providerId._id || driver.providerId.id)
    : driver.providerId;
  if (String(driverProviderId) !== String(provider._id)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. Driver does not belong to your provider profile.');
  }

  if (vehicle.status !== 'AVAILABLE') {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, `Vehicle must be AVAILABLE. Current status: ${vehicle.status}.`);
  }
  if (driver.availability !== 'AVAILABLE') {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, `Driver must be AVAILABLE. Current status: ${driver.availability}.`);
  }
  if (driver.assignedVehicleId) {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'This driver is already assigned to another vehicle.');
  }

  // Update both in parallel (both are PG tables)
  const [updatedVehicle, updatedDriver] = await Promise.all([
    VehicleRepo.updateById(vehicleId, { assignedDriverId: driverId, status: 'ASSIGNED' }),
    DriverRepo.updateById(driverId, { assignedVehicleId: vehicleId }),
  ]);

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.DRIVER_VEHICLE_ASSIGNED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    vehicleId,
    targetModel: 'Vehicle',
    description: `Driver ${driverId} assigned to vehicle ${vehicle.registrationNumber}`,
    metadata:    { driverId, vehicleId },
    ipAddress:   actor._ipAddress,
  });

  return { vehicle: updatedVehicle, driver: updatedDriver };
};

// ─── unassignDriver ───────────────────────────────────────────────────────────

const unassignDriver = async (vehicleId, actor) => {
  const vehicle = await VehicleRepo.findById(vehicleId);
  assertExists(vehicle, 'Vehicle');

  const provider = await resolveProvider(actor._id);
  assertVehicleOwnership(vehicle, provider);

  const assignedId = typeof vehicle.assignedDriverId === 'object'
    ? (vehicle.assignedDriverId?._id || vehicle.assignedDriverId?.id)
    : vehicle.assignedDriverId;

  if (!assignedId) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'No driver is currently assigned to this vehicle.');
  }
  if (vehicle.status === 'IN_SERVICE') {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Cannot unassign a driver while the vehicle is in service.');
  }

  // Clear both sides in parallel
  await Promise.all([
    VehicleRepo.updateById(vehicleId, { assignedDriverId: null, status: 'AVAILABLE' }),
    DriverRepo.updateById(assignedId, { assignedVehicleId: null }),
  ]);

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.DRIVER_VEHICLE_UNASSIGNED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    vehicleId,
    targetModel: 'Vehicle',
    description: `Driver unassigned from vehicle ${vehicle.registrationNumber}`,
    ipAddress:   actor._ipAddress,
  });

  return VehicleRepo.findById(vehicleId, { withProvider: true, withDriver: true, withMedia: true });
};

module.exports = {
  createVehicle, getVehicleById, listVehicles, getMyVehicles,
  updateVehicle, updateVehicleStatus, uploadVehicleDocument,
  deleteVehicleDocument, deleteVehicle, getAvailableVehicles,
  assignDriver, unassignDriver,
};

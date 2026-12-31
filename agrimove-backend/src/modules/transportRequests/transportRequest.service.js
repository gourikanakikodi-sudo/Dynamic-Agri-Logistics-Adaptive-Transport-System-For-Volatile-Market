
'use strict';

/**
 * Transport Request Service — PostgreSQL implementation.
 * Includes Uber-style distance and vehicle-based fare estimation.
 */

const TRRepo = require('../../db/repositories/transport_request.repository');
const CropRepo = require('../../db/repositories/crop.repository');
const ProviderRepo = require('../../db/repositories/provider.repository');
const QuotationRepo = require('../../db/repositories/quotation.repository');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { assertExists } = require('../../utils/ownershipCheck');
const AuditLog = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../../constants/auditEvents.constants');
const {
  REQUEST_STATUS,
  REQUEST_VALID_TRANSITIONS,
} = require('../../constants/requestStatus.constants');
const { ADMIN_ROLES, ROLES } = require('../../constants/roles.constants');

const { calculateFare } = require('../../services/pricingService');
const { getRoadDistanceKm } = require('../../services/routeDistanceService');
const { isValidCoordinates } = require('../../services/locationService');
const { pgPool } = require('../../config/postgres');
const { getIO } = require('../../config/socket');

/**
 * Calculate a fare estimate.
 * Requires pickup/destination coordinates and a selected vehicle.
 * Does not create or save a transport request.
 */
const getTransportQuote = async (data) => {
  if (!data || !data.preferredVehicleType) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Select a vehicle type to calculate the fare.'
    );
  }

  if (!Number.isFinite(data.quantityTonnes) || data.quantityTonnes <= 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'A valid cargo quantity in tonnes is required.'
    );
  }

  let route;

  try {
    route = await getRoadDistanceKm(
      data.pickupLocation,
      data.destination
    );
  } catch (error) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Could not calculate route distance: ${error.message}`
    );
  }

  const { rows } = await pgPool.query(
    `SELECT value FROM pricing_config
     WHERE key = 'BASE_TRANSPORT_TARIFF_PER_KM'
     LIMIT 1`
  );
  const configuredRate = rows.length > 0 ? Number(rows[0].value) : undefined;

  return {
    ...calculateFare(
      route.distanceKm,
      data.preferredVehicleType,
      data.quantityTonnes,
      configuredRate
    ),
    estimatedDuration: route.duration,
    distanceSource: route.distanceSource,
    distanceApproximate: route.distanceApproximate,
  };
};

/**
 * Create a draft transport request.
 * Pricing is not persisted here because the existing database schema
 * has not yet been verified to contain fare and distance columns.
 */
const createRequest = async (requesterId, data, actor) => {
  if (!isValidCoordinates(data.pickupLocation?.coordinates)) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY,
      'Pickup coordinates are required as [longitude, latitude]. Resolve the pickup location before submitting.');
  }
  if (!isValidCoordinates(data.destination?.coordinates)) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY,
      'Destination coordinates are required as [longitude, latitude]. Resolve the destination before submitting.');
  }

  const crop = await CropRepo.findById(data.cropId);
  assertExists(crop, 'Crop');

  if (!crop.isActive) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      'Selected crop is not active.'
    );
  }

  const now = new Date();

  if (new Date(data.requestedPickupTime) < now) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Pickup time cannot be in the past.'
    );
  }

  if (actor.role === ROLES.FARMER && !data.cropListingId)
    throw new ApiError(422, 'Select an available produce listing.');
  if (data.cropListingId) {
    const available = await pgPool.query(
      `SELECT id FROM farmer_crop_listings WHERE id=$1 AND farmer_id=$2 AND crop_id=$3
        AND status='AVAILABLE' AND quantity_kg >= $4 * 1000::numeric`,
      [data.cropListingId, requesterId, data.cropId, data.quantityTonnes]);
    if (!available.rowCount) throw new ApiError(422, 'Produce unavailable or weight exceeds listing.');
  }
  const request = await TRRepo.create({
    listingId: data.cropListingId,
    requesterId,
    cropId: data.cropId,
    cropName: crop.name,
    cropCategory: crop.category,
    perishabilityLevel: crop.perishabilityLevel,
    quantityTonnes: data.quantityTonnes,
    unit: data.unit,
    pickupLocation: data.pickupLocation,
    destination: data.destination,
    requestedPickupTime: new Date(data.requestedPickupTime),
    deliveryDeadline: new Date(data.deliveryDeadline),
    preferredVehicleType: data.preferredVehicleType,
    budgetMax: data.budgetMax,
    specialRequirements: data.specialRequirements,
    notes: data.notes,
    status: REQUEST_STATUS.DRAFT,
  });

  AuditLog.log({
    eventType: AUDIT_EVENTS.SHIPMENT_CREATED,
    actorId: actor._id,
    actorRole: actor.role,
    targetId: request._id,
    targetModel: 'TransportRequest',
    description: `Transport request created by ${actor.email} for ${crop.name}`,
    ipAddress: actor._ipAddress,
  });

  return request;
};

const submitRequest = async (requestId, actorId) => {
  const request = await TRRepo.findById(requestId);
  assertExists(request, 'Transport request');

  if (String(request.requesterId) !== String(actorId)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied.');
  }

  const allowed = REQUEST_VALID_TRANSITIONS[request.status] || [];

  if (!allowed.includes(REQUEST_STATUS.OPEN)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Request cannot transition from ${request.status} to OPEN.`
    );
  }

  try {
    return await TRRepo.updateById(requestId, { status: REQUEST_STATUS.OPEN });
  } catch (error) {
    if (error.code === '23514') throw new ApiError(409, 'Produce is no longer available.');
    throw error;
  }
};

const listRequests = async (query, actor) => {
  const {
    page,
    limit,
    sort,
    order,
    status,
    requesterId,
    cropId,
  } = query;

  const opts = {
    page,
    limit,
    sort,
    order,
    cropId,
  };

  const vendor = [ROLES.AGENT, ROLES.LOGISTICS_PROVIDER].includes(actor.role);
  if (vendor) {
    const profile = await require('../../db/repositories/provider.repository').findByUserId(actor._id);
    if (!profile?.isActive || profile.verificationStatus !== 'VERIFIED')
      throw new ApiError(403, 'A verified fleet is required.');
    opts.excludeRejectedByProviderId = profile.id;
    const providerVisibleStatuses = [
      REQUEST_STATUS.OPEN,
      REQUEST_STATUS.MATCHED,
    ];
    if (status && !providerVisibleStatuses.includes(status)) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'Logistics providers can only view open or matched transport requests.'
      );
    }
    opts.statuses = status ? [status] : providerVisibleStatuses;
  } else {
    opts.status = status;
  }

  if (!ADMIN_ROLES.includes(actor.role) && !vendor) {
    opts.requesterId = actor._id;
  } else if (ADMIN_ROLES.includes(actor.role) && requesterId) {
    opts.requesterId = requesterId;
  }

  return TRRepo.list(opts);
};

const getRequestById = async (requestId, actor) => {
  const request = await TRRepo.findById(requestId, {
    withCrop: true,
    withRequester: true,
  });

  assertExists(request, 'Transport request');

  if (!ADMIN_ROLES.includes(actor.role)) {
    const ownerId =
      typeof request.requesterId === 'object'
        ? (request.requesterId._id || request.requesterId.id)
        : request.requesterId;

    if (String(ownerId) !== String(actor._id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied.');
    }
  }

  return request;
};

const updateRequest = async (requestId, updates, actorId) => {
  const request = await TRRepo.findById(requestId);
  assertExists(request, 'Transport request');

  if (String(request.requesterId) !== String(actorId)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied.');
  }

  const editableStatuses = [
    REQUEST_STATUS.DRAFT,
    REQUEST_STATUS.OPEN,
  ];

  if (!editableStatuses.includes(request.status)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      'Cannot edit a request that is already matched, booked, or further along.'
    );
  }

  if (request.listingId && (updates.cropId || updates.quantityTonnes || updates.cropListingId))
    throw new ApiError(422, 'Cancel this request before changing the reserved produce.');
  const fields = {};

  if (updates.quantityTonnes !== null && updates.quantityTonnes !== undefined) {
    fields.quantityTonnes = updates.quantityTonnes;
  }

  if (updates.unit !== null && updates.unit !== undefined) {
    fields.unit = updates.unit;
  }

  if (updates.preferredVehicleType !== null && updates.preferredVehicleType !== undefined) {
    fields.preferredVehicleType = updates.preferredVehicleType;
  }

  if (updates.budgetMax !== null && updates.budgetMax !== undefined) {
    fields.budgetMax = updates.budgetMax;
  }

  if (updates.specialRequirements !== null && updates.specialRequirements !== undefined) {
    fields.specialRequirements = updates.specialRequirements;
  }

  if (updates.notes !== null && updates.notes !== undefined) {
    fields.notes = updates.notes;
  }

  if (updates.requestedPickupTime !== null && updates.requestedPickupTime !== undefined) {
    fields.requestedPickupTime = new Date(updates.requestedPickupTime);
  }

  if (updates.deliveryDeadline !== null && updates.deliveryDeadline !== undefined) {
    fields.deliveryDeadline = new Date(updates.deliveryDeadline);
  }

  return TRRepo.updateById(requestId, fields);
};

const cancelRequest = async (requestId, actorId, reason) => {
  const request = await TRRepo.findById(requestId);
  assertExists(request, 'Transport request');

  if (String(request.requesterId) !== String(actorId)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied.');
  }

  const allowed = REQUEST_VALID_TRANSITIONS[request.status] || [];

  if (!allowed.includes(REQUEST_STATUS.CANCELLED)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Request cannot be cancelled from status: ${request.status}.`
    );
  }

  const fields = {
    status: REQUEST_STATUS.CANCELLED,
  };

  if (reason) {
    fields.cancellationReason = reason;
  }

  return TRRepo.updateById(requestId, fields);
};

const rejectRequestForProvider = async (requestId, actor, reason = '') => {
  const provider = await ProviderRepo.findByUserId(actor._id);
  if (!provider || !provider.isActive || provider.verificationStatus !== 'VERIFIED') {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'A verified, active provider profile is required.');
  }

  const request = await TRRepo.findById(requestId);
  assertExists(request, 'Transport request');
  if (![REQUEST_STATUS.OPEN, REQUEST_STATUS.MATCHED].includes(request.status)) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Only open or matched requests can be rejected. Current status: ${request.status}.`);
  }
  if (request.deliveryDeadline && new Date(request.deliveryDeadline) < new Date()) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'This transport request has expired.');
  }
  if (await QuotationRepo.findPendingByRequestAndProvider(requestId, provider.id)) {
    throw new ApiError(HTTP_STATUS.CONFLICT,
      'Withdraw your pending quotation before rejecting this request.');
  }

  let decision;
  try {
    const { rows } = await pgPool.query(
      `INSERT INTO provider_request_rejections(request_id, provider_id, reason)
       VALUES($1,$2,$3) RETURNING id,request_id AS "requestId",provider_id AS "providerId",reason,created_at AS "createdAt"`,
      [requestId, provider.id, reason]
    );
    decision = { ...rows[0], status: 'REJECTED' };
  } catch (error) {
    if (error.code === '23505') {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'Your provider has already rejected this request.');
    }
    throw error;
  }

  AuditLog.log({
    eventType: AUDIT_EVENTS.PROVIDER_REQUEST_REJECTED,
    actorId: actor._id,
    actorRole: actor.role,
    targetId: requestId,
    targetModel: 'TransportRequest',
    description: `Provider ${provider.companyName} rejected transport request ${requestId}`,
    metadata: { providerId: String(provider.id), reason: reason || null },
    ipAddress: actor._ipAddress,
  });

  try {
    const io = getIO();
    const farmerId = request.requesterId?._id || request.requesterId?.id || request.requesterId;
    io?.to(`user:${String(farmerId)}`).emit('transport_request:provider_rejected', {
      requestId: String(requestId),
      providerName: provider.companyName,
      reason: reason || null,
    });
  } catch (_) {
    // The recorded provider decision remains authoritative if sockets are unavailable.
  }
  return decision;
};

const listProviderRejections = async (actor) => {
  const params = [];
  let scope;
  if ([ROLES.AGENT, ROLES.LOGISTICS_PROVIDER].includes(actor.role)) {
    const provider = await ProviderRepo.findByUserId(actor._id);
    if (!provider || !provider.isActive || provider.verificationStatus !== 'VERIFIED') {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'A verified, active provider profile is required.');
    }
    params.push(provider.id);
    scope = 'pr.provider_id = $1';
  } else if (actor.role === ROLES.FARMER) {
    params.push(actor._id);
    scope = 'tr.requester_id = $1';
  } else {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Provider rejection history is not available for this role.');
  }

  const { rows } = await pgPool.query(
    `SELECT pr.id, pr.request_id AS "requestId", pr.provider_id AS "providerId",
            pr.reason, pr.created_at AS "createdAt",
            lp.company_name AS "providerName",
            tr.crop_name AS "cropName", tr.quantity_tonnes AS "quantityTonnes",
            tr.pickup_address AS "pickupAddress",
            tr.destination_address AS "destinationAddress",
            tr.status AS "requestStatus"
       FROM provider_request_rejections pr
       JOIN transport_requests tr ON tr.id = pr.request_id
       JOIN logistics_providers lp ON lp.id = pr.provider_id
      WHERE ${scope}
      ORDER BY pr.created_at DESC`
  , params);
  return rows;
};

module.exports = {
  createRequest,
  getTransportQuote,
  submitRequest,
  listRequests,
  getRequestById,
  updateRequest,
  cancelRequest,
  rejectRequestForProvider,
  listProviderRejections,
};

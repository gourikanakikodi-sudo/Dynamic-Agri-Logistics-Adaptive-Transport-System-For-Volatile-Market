'use strict';

/**
 * Quotation Service — Authoritative PostgreSQL implementation
 */

const QuotationRepo = require('../../db/repositories/quotation.repository');
const ProviderRepo  = require('../../db/repositories/provider.repository');
const TRRepo        = require('../../db/repositories/transport_request.repository');
const VehicleRepo   = require('../../db/repositories/vehicle.repository');
const { pgPool }    = require('../../config/postgres');
const ApiError      = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const {
  assertExists,
  assertOwnership,
  assertValidTransition,
} = require('../../utils/ownershipCheck');
const AuditLog         = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../../constants/auditEvents.constants');
const {
  QUOTATION_STATUS,
  QUOTATION_VALID_TRANSITIONS,
} = require('../../constants/quotationStatus.constants');
const { REQUEST_STATUS } = require('../../constants/requestStatus.constants');
const { ADMIN_ROLES, ROLES } = require('../../constants/roles.constants');
const { getIO } = require('../../config/socket');
const { sendPushNotification } = require('../notifications/notification.service');
const { NOTIFICATION_EVENTS } = require('../../constants/notificationEvents.constants');
const logger = require('../../config/logger');

// ─── Helpers ──────────────────────────────────────────────────────────────────

const safeSocketEmit = (room, event, payload) => {
  try {
    const io = getIO();
    if (io) {
      io.to(room).emit(event, payload);
    }
  } catch (err) {
    logger.debug(`Socket emit to ${room} failed: ${err.message}`);
  }
};

// ─── createQuotation ─────────────────────────────────────────────────────────

const createQuotation = async (actorUserId, data, actor) => {
  // Resolve logistics provider profile from PostgreSQL
  const provider = await ProviderRepo.findByUserId(actorUserId);
  if (!provider) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'You must have a logistics provider profile to submit quotations.');
  }
  if (provider.verificationStatus !== 'VERIFIED' || !provider.isActive) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Only verified and active providers may submit quotations.');
  }

  // Transport request from PostgreSQL
  const transportRequest = await TRRepo.findById(data.transportRequestId);
  assertExists(transportRequest, 'Transport request');

  const quotableStatuses = [REQUEST_STATUS.OPEN, REQUEST_STATUS.MATCHED];
  if (!quotableStatuses.includes(transportRequest.status)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Quotations can only be submitted for OPEN or MATCHED requests. Current status: ${transportRequest.status}.`
    );
  }

  // Check deadline has not passed (request is not expired)
  if (transportRequest.deliveryDeadline && new Date(transportRequest.deliveryDeadline) < new Date()) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      'Cannot submit quotation: transport request delivery deadline has passed.'
    );
  }

  const providerRejection = await pgPool.query(
    `SELECT 1 FROM provider_request_rejections
     WHERE request_id=$1 AND provider_id=$2 LIMIT 1`,
    [data.transportRequestId, provider.id]
  );
  if (providerRejection.rowCount) {
    throw new ApiError(HTTP_STATUS.CONFLICT,
      'Your provider has already rejected this transport request.');
  }

  // Date sanity checks
  if (data.estimatedPickupDate && new Date(data.estimatedPickupDate) < new Date(Date.now() - 24 * 3600 * 1000)) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Estimated pickup date cannot be in the past.');
  }
  if (data.estimatedDeliveryDate && transportRequest.deliveryDeadline && new Date(data.estimatedDeliveryDate) > new Date(transportRequest.deliveryDeadline)) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Estimated delivery date cannot be after the transport request delivery deadline.');
  }

  // If a vehicle was explicitly specified, verify it belongs to the provider
  if (data.vehicleId) {
    const vehicle = await VehicleRepo.findById(data.vehicleId);
    assertExists(vehicle, 'Vehicle');
    if (vehicle.status !== 'AVAILABLE' || vehicle.capacity.weightTons < transportRequest.quantityTonnes)
      throw new ApiError(409, 'Select an available vehicle with sufficient capacity.');
    const vehicleProviderId = vehicle.providerId?._id || vehicle.providerId?.id || vehicle.providerId;
    if (String(vehicleProviderId) !== String(provider.id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'The specified vehicle does not belong to your provider profile.');
    }
  }

  const requestCropId = transportRequest.cropId?._id ||
    transportRequest.cropId?.id || transportRequest.cropId;
  const { rows: eligibleFleet } = await pgPool.query(
    `SELECT v.id FROM vehicles v JOIN crops c ON c.id=$3
     WHERE v.provider_id=$1 AND NOT v.is_deleted AND v.status='AVAILABLE'
       AND v.capacity_weight_tons >= $2
       AND (NOT c.requires_refrigeration OR v.vehicle_type='REFRIGERATED_TRUCK')
       AND ($4::uuid IS NULL OR v.id=$4)
       AND NOT EXISTS (SELECT 1 FROM trips t
         WHERE t.vehicle_id=v.id AND t.status IN ('ASSIGNED','ACCEPTED','IN_PROGRESS'))
     LIMIT 1`,
    [provider.id, transportRequest.quantityTonnes, requestCropId, data.vehicleId || null]
  );
  if (!eligibleFleet.length) {
    throw new ApiError(HTTP_STATUS.CONFLICT,
      'No available vehicle in your fleet meets this request’s capacity and produce requirements.');
  }

  // Prevent duplicate PENDING quotation for same request + provider
  const existingActive = await QuotationRepo.findPendingByRequestAndProvider(
    data.transportRequestId,
    provider.id
  );

  if (existingActive) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      'You already have a pending quotation for this transport request. Withdraw it before submitting a new one.'
    );
  }

  let quotation;
  try {
    quotation = await QuotationRepo.create({
      transportRequestId:    data.transportRequestId,
      providerId:            provider.id,
      vehicleId: data.vehicleId,
      proposedPrice:         data.proposedPrice,
      estimatedPickupDate:   data.estimatedPickupDate   ? new Date(data.estimatedPickupDate)   : null,
      estimatedDeliveryDate: data.estimatedDeliveryDate ? new Date(data.estimatedDeliveryDate) : null,
      notes:                 data.notes || '',
      status:                QUOTATION_STATUS.PENDING,
    });
  } catch (error) {
    if (error.code === '23505') {
      throw new ApiError(HTTP_STATUS.CONFLICT,
        'You already have a pending quotation for this transport request. Withdraw it before submitting another.');
    }
    throw error;
  }

  AuditLog.log({
    eventType:   AUDIT_EVENTS.QUOTATION_CREATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    quotation._id,
    targetModel: 'Quotation',
    description: `Provider ${actor.email} submitted quotation for request ${data.transportRequestId}`,
    metadata:    { proposedPrice: data.proposedPrice, providerId: String(provider.id) },
    ipAddress:   actor._ipAddress,
  });

  const farmerId = transportRequest.requesterId?._id || transportRequest.requesterId?.id || transportRequest.requesterId;
  safeSocketEmit(`user:${String(farmerId)}`, 'quotation:received', {
    quotationId:   String(quotation._id),
    requestId:     String(data.transportRequestId),
    proposedPrice: quotation.proposedPrice,
    providerName:  provider.companyName,
    createdAt:     quotation.createdAt,
  });

  sendPushNotification(String(farmerId), {
    title: 'New Quotation Received',
    body:  `${provider.companyName} submitted a quotation of ₹${quotation.proposedPrice.toFixed(2)} for your transport request.`,
    data:  {
      type:        NOTIFICATION_EVENTS.QUOTATION_RECEIVED,
      quotationId: String(quotation._id),
      requestId:   String(data.transportRequestId),
    },
  });

  return quotation;
};

// ─── getQuotationById ────────────────────────────────────────────────────────

const getQuotationById = async (quotationId, actor) => {
  const quotation = await QuotationRepo.findById(quotationId);
  assertExists(quotation, 'Quotation');

  if (!ADMIN_ROLES.includes(actor.role)) {
    let canAccess = false;

    // Shipper: owns the transport request
    if (quotation.transportRequestId) {
      const requesterId = quotation.transportRequestId.requesterId?._id ||
        quotation.transportRequestId.requesterId?.id ||
        quotation.transportRequestId.requesterId;
      if (requesterId && String(requesterId) === String(actor._id)) {
        canAccess = true;
      }
    }

    // Provider: owns the quotation
    if (!canAccess && [ROLES.AGENT, ROLES.LOGISTICS_PROVIDER].includes(actor.role)) {
      const provider = await ProviderRepo.findByUserId(actor._id);
      if (provider) {
        const lpId = quotation.providerId?._id ||
          quotation.providerId?.id ||
          quotation.providerId;
        if (String(provider.id) === String(lpId)) {
          canAccess = true;
        }
      }
    }

    if (!canAccess) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. You do not own this quotation or its transport request.');
    }
  }

  return quotation;
};

// ─── listQuotations ──────────────────────────────────────────────────────────

const listQuotations = async (query, actor) => {
  const { page, limit, sort, order, status, transportRequestId, providerId } = query;
  const filter = {};

  if (!ADMIN_ROLES.includes(actor.role)) {
    if ([ROLES.AGENT, ROLES.LOGISTICS_PROVIDER].includes(actor.role)) {
      const provider = await ProviderRepo.findByUserId(actor._id);
      if (!provider) {
        return {
          data: [],
          pagination: { currentPage: 1, totalPages: 0, totalRecords: 0, limit: limit || 10, hasNextPage: false, hasPrevPage: false },
        };
      }
      filter.providerId = provider.id;
    } else {
      // Farmer: find their request IDs from PostgreSQL
      const { rows } = await pgPool.query(
        'SELECT id FROM transport_requests WHERE requester_id = $1',
        [actor._id]
      );
      const ownRequestIds = rows.map((r) => r.id);
      if (ownRequestIds.length === 0) {
        return {
          data: [],
          pagination: { currentPage: 1, totalPages: 0, totalRecords: 0, limit: limit || 10, hasNextPage: false, hasPrevPage: false },
        };
      }

      if (transportRequestId) {
        if (!ownRequestIds.includes(transportRequestId)) {
          return {
            data: [],
            pagination: { currentPage: 1, totalPages: 0, totalRecords: 0, limit: limit || 10, hasNextPage: false, hasPrevPage: false },
          };
        }
        filter.transportRequestId = transportRequestId;
      } else {
        filter.transportRequestId = ownRequestIds;
      }
    }
  } else {
    if (transportRequestId) { filter.transportRequestId = transportRequestId; }
    if (providerId)         { filter.providerId = providerId; }
  }

  if (status) { filter.status = status; }

  return QuotationRepo.list(filter, { page, limit, sort, order });
};

// ─── updateQuotation ─────────────────────────────────────────────────────────

const updateQuotation = async (quotationId, updates, actor) => {
  const quotation = await QuotationRepo.findById(quotationId);
  assertExists(quotation, 'Quotation');

  if (!ADMIN_ROLES.includes(actor.role)) {
    const provider = await ProviderRepo.findByUserId(actor._id);
    if (!provider) { throw new ApiError(HTTP_STATUS.FORBIDDEN, 'No provider profile found.'); }
    const lpId = quotation.providerId?._id || quotation.providerId?.id || quotation.providerId;
    assertOwnership(lpId, provider.id, 'Quotation');

    if (quotation.status !== QUOTATION_STATUS.PENDING) {
      throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, `Only PENDING quotations may be edited. Current status: ${quotation.status}.`);
    }
  }

  // Date consistency checks
  const newPickup = updates.estimatedPickupDate ? new Date(updates.estimatedPickupDate) : quotation.estimatedPickupDate;
  const newDelivery = updates.estimatedDeliveryDate ? new Date(updates.estimatedDeliveryDate) : quotation.estimatedDeliveryDate;
  if (newPickup && newDelivery && new Date(newDelivery) <= new Date(newPickup)) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'estimatedDeliveryDate must be after estimatedPickupDate.');
  }

  return QuotationRepo.update(quotationId, updates);
};

// ─── updateQuotationStatus ───────────────────────────────────────────────────

const updateQuotationStatus = async (quotationId, newStatus, actor, reason) => {
  if (newStatus === QUOTATION_STATUS.ACCEPTED) {
    // Transactional acceptance: locks rows, validates transitions, associates/creates booking, rejects competitors
    const txResult = await QuotationRepo.acceptQuotationTx(quotationId, actor._id, actor.role);
    const { quotation, bookingId, transportRequest, providerId } = txResult;

    AuditLog.log({
      eventType:   AUDIT_EVENTS.QUOTATION_ACCEPTED,
      actorId:     actor._id,
      actorRole:   actor.role,
      targetId:    quotation._id,
      targetModel: 'Quotation',
      description: `Quotation ${quotation._id} accepted by ${actor.email}. Booking ${bookingId} confirmed.`,
      metadata:    { bookingId, proposedPrice: quotation.proposedPrice, transportRequestId: transportRequest.id },
      ipAddress:   actor._ipAddress,
    });

    AuditLog.log({
      eventType:   AUDIT_EVENTS.BOOKING_CONFIRMED,
      actorId:     actor._id,
      actorRole:   actor.role,
      targetId:    bookingId,
      targetModel: 'Booking',
      description: `Booking ${bookingId} confirmed via accepted quotation ${quotation._id}`,
      metadata:    { quotationId: quotation._id, transportRequestId: transportRequest.id },
      ipAddress:   actor._ipAddress,
    });

    // Notify provider via socket and push
    const providerUser = quotation.providerId?.userId || quotation.providerId?.user_id;
    if (providerUser) {
      safeSocketEmit(`user:${String(providerUser)}`, 'quotation:accepted', {
        quotationId: String(quotation._id),
        requestId:   String(transportRequest.id),
        bookingId:   String(bookingId),
        status:      QUOTATION_STATUS.ACCEPTED,
        updatedAt:   new Date(),
      });

      sendPushNotification(String(providerUser), {
        title: 'Quotation Accepted!',
        body:  `Your quotation for ${transportRequest.crop_name || 'agricultural transport'} has been accepted. Booking confirmed.`,
        data:  {
          type:        NOTIFICATION_EVENTS.QUOTATION_ACCEPTED,
          quotationId: String(quotation._id),
          bookingId:   String(bookingId),
          requestId:   String(transportRequest.id),
        },
      });
    }

    // Notify farmer via socket
    safeSocketEmit(`user:${String(actor._id)}`, 'booking:confirmed', {
      bookingId:   String(bookingId),
      requestId:   String(transportRequest.id),
      quotationId: String(quotation._id),
      status:      'CONFIRMED',
      updatedAt:   new Date(),
    });

    return quotation;
  }

  // For REJECTED and WITHDRAWN
  const quotation = await QuotationRepo.findById(quotationId);
  assertExists(quotation, 'Quotation');

  const transportRequest = quotation.transportRequestId;
  assertExists(transportRequest, 'Transport request');

  if (!ADMIN_ROLES.includes(actor.role)) {
    if (newStatus === QUOTATION_STATUS.WITHDRAWN) {
      const provider = await ProviderRepo.findByUserId(actor._id);
      if (!provider) { throw new ApiError(HTTP_STATUS.FORBIDDEN, 'No provider profile found.'); }
      const lpId = quotation.providerId?._id || quotation.providerId?.id || quotation.providerId;
      assertOwnership(lpId, provider.id, 'Quotation');
    } else {
      const requestOwnerId = transportRequest.requesterId?._id ||
        transportRequest.requesterId?.id ||
        transportRequest.requesterId;
      if (String(requestOwnerId) !== String(actor._id)) {
        throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Only the transport request owner can accept or reject quotations.');
      }
    }
  }

  assertValidTransition(quotation.status, newStatus, QUOTATION_VALID_TRANSITIONS, 'Quotation');

  const updatedQuotation = await QuotationRepo.update(quotationId, { status: newStatus });

  const eventMap = {
    [QUOTATION_STATUS.REJECTED]:  AUDIT_EVENTS.QUOTATION_REJECTED,
    [QUOTATION_STATUS.WITHDRAWN]: AUDIT_EVENTS.QUOTATION_CREATED,
  };

  AuditLog.log({
    eventType:   eventMap[newStatus] || AUDIT_EVENTS.QUOTATION_CREATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    quotation._id,
    targetModel: 'Quotation',
    description: `Quotation ${quotation._id} status changed to ${newStatus} by ${actor.email}`,
    metadata:    { reason: reason || null, newStatus },
    ipAddress:   actor._ipAddress,
  });

  if (newStatus === QUOTATION_STATUS.REJECTED) {
    const providerUser = quotation.providerId?.userId || quotation.providerId?.user_id;
    if (providerUser) {
      safeSocketEmit(`user:${String(providerUser)}`, 'quotation:rejected', {
        quotationId: String(quotation._id),
        requestId:   String(transportRequest._id || transportRequest.id),
        reason:      reason || null,
        status:      QUOTATION_STATUS.REJECTED,
      });

      sendPushNotification(String(providerUser), {
        title: 'Quotation Rejected',
        body:  `Your quotation for ${transportRequest.cropName || 'agricultural transport'} was not accepted.${reason ? ` Reason: ${reason}` : ''}`,
        data:  {
          type:        NOTIFICATION_EVENTS.QUOTATION_REJECTED,
          quotationId: String(quotation._id),
        },
      });
    }
  } else if (newStatus === QUOTATION_STATUS.WITHDRAWN) {
    const farmerId = transportRequest.requesterId?._id || transportRequest.requesterId?.id || transportRequest.requesterId;
    safeSocketEmit(`user:${String(farmerId)}`, 'quotation:withdrawn', {
      quotationId: String(quotation._id),
      requestId:   String(transportRequest._id || transportRequest.id),
      status:      QUOTATION_STATUS.WITHDRAWN,
    });
  }

  return updatedQuotation;
};

// ─── deleteQuotation ─────────────────────────────────────────────────────────

const deleteQuotation = async (quotationId, actor) => {
  const quotation = await QuotationRepo.findById(quotationId);
  assertExists(quotation, 'Quotation');

  if (!ADMIN_ROLES.includes(actor.role)) {
    const provider = await ProviderRepo.findByUserId(actor._id);
    if (!provider) { throw new ApiError(HTTP_STATUS.FORBIDDEN, 'No provider profile found.'); }
    const lpId = quotation.providerId?._id || quotation.providerId?.id || quotation.providerId;
    assertOwnership(lpId, provider.id, 'Quotation');

    const deletableStatuses = [QUOTATION_STATUS.PENDING, QUOTATION_STATUS.WITHDRAWN];
    if (!deletableStatuses.includes(quotation.status)) {
      throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, `Only PENDING or WITHDRAWN quotations may be deleted. Current status: ${quotation.status}.`);
    }
  }

  await QuotationRepo.remove(quotationId);
};

// ─── listByTransportRequest ──────────────────────────────────────────────────

const listByTransportRequest = async (transportRequestId, query, actor) => {
  const transportRequest = await TRRepo.findById(transportRequestId);
  assertExists(transportRequest, 'Transport request');

  const { page, limit, sort, order, status } = query;
  const filter = { transportRequestId };

  if (!ADMIN_ROLES.includes(actor.role)) {
    const ownerId = typeof transportRequest.requesterId === 'object'
      ? String(transportRequest.requesterId._id || transportRequest.requesterId.id)
      : String(transportRequest.requesterId);

    if ([ROLES.AGENT, ROLES.LOGISTICS_PROVIDER].includes(actor.role)) {
      const provider = await ProviderRepo.findByUserId(actor._id);
      if (!provider) {
        return {
          data: [],
          pagination: { currentPage: 1, totalPages: 0, totalRecords: 0, limit: limit || 10, hasNextPage: false, hasPrevPage: false },
        };
      }
      filter.providerId = provider.id;
    } else if (ownerId !== String(actor._id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. You do not own this transport request.');
    }
  }

  if (status) { filter.status = status; }

  return QuotationRepo.list(filter, { page, limit, sort, order });
};

// ─── listProviderQuotations ──────────────────────────────────────────────────

const listProviderQuotations = async (query, actor) => {
  const provider = await ProviderRepo.findByUserId(actor._id);
  if (!provider) {
    return {
      data: [],
      pagination: { currentPage: 1, totalPages: 0, totalRecords: 0, limit: query.limit || 10, hasNextPage: false, hasPrevPage: false },
    };
  }

  const { page, limit, sort, order, status } = query;
  const filter = { providerId: provider.id };
  if (status) { filter.status = status; }

  return QuotationRepo.list(filter, { page, limit, sort, order });
};

module.exports = {
  createQuotation,
  getQuotationById,
  listQuotations,
  updateQuotation,
  updateQuotationStatus,
  deleteQuotation,
  listByTransportRequest,
  listProviderQuotations,
};

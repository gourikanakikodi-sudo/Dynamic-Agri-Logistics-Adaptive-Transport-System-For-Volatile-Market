'use strict';

/**
 * Logistics Provider Service — PostgreSQL implementation (Step 5D)
 *
 * All Mongoose LogisticsProvider model calls replaced with ProviderRepository.
 * The Mongoose model is NOT imported here — it stays intact for other modules.
 * Public method signatures and returned shapes are unchanged.
 */

const ProviderRepo = require('../../db/repositories/provider.repository');
const ApiError     = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { assertExists } = require('../../utils/ownershipCheck');
const { uploadToCloudinary, deleteFromCloudinary, UPLOAD_FOLDERS } = require('../../utils/uploadToCloudinary');
const AuditLogService = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../../constants/auditEvents.constants');
const logger = require('../../config/logger');
const { ADMIN_ROLES } = require('../../constants/roles.constants');

// ─── createProvider ───────────────────────────────────────────────────────────

const createProvider = async (userId, data, actor) => {
  const exists = await ProviderRepo.existsByUserId(userId);
  if (exists) {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'A logistics provider profile already exists for your account.');
  }

  const provider = await ProviderRepo.create({
    userId,
    providerType:       data.providerType,
    companyName:        data.companyName,
    ownerName:          data.ownerName,
    registrationNumber: data.registrationNumber,
    gstNumber:          data.gstNumber,
    panNumber:          data.panNumber,
    contactEmail:       data.contactEmail,
    contactPhone:       data.contactPhone,
    address:            data.address,
    serviceZones:       data.serviceZones || [],
    verificationStatus: 'PENDING',
    isActive:           false,
  });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.PROVIDER_REGISTERED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    provider._id,
    targetModel: 'LogisticsProvider',
    description: `New logistics provider registered: ${provider.companyName}`,
    metadata:    { providerType: provider.providerType, serviceZones: provider.serviceZones },
    ipAddress:   actor._ipAddress,
    userAgent:   actor._userAgent,
  });

  return provider;
};

// ─── getMyProvider ────────────────────────────────────────────────────────────

const getMyProvider = async (userId) => {
  const provider = await ProviderRepo.findByUserId(userId, { withUser: true, withDocs: true });
  assertExists(provider, 'Logistics provider profile');
  return provider;
};

// ─── updateProvider ───────────────────────────────────────────────────────────

const updateProvider = async (userId, updates, actor) => {
  const provider = await ProviderRepo.findByUserId(userId);
  assertExists(provider, 'Logistics provider profile');

  // Flatten address into the update fields
  const fields = { ...updates };
  if (updates.address) {
    fields.address = updates.address; // provider.repository.updateById handles this
  }

  const updated = await ProviderRepo.updateById(provider._id, fields);

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.PROVIDER_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    provider._id,
    targetModel: 'LogisticsProvider',
    description: `Provider ${provider.companyName} profile updated`,
    metadata:    { updatedFields: Object.keys(updates) },
  });

  return updated;
};

// ─── updateServiceZones ───────────────────────────────────────────────────────

const updateServiceZones = async (userId, serviceZones, actor) => {
  const provider = await ProviderRepo.findByUserId(userId);
  assertExists(provider, 'Logistics provider profile');

  const updated = await ProviderRepo.updateById(provider._id, { serviceZones });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.PROVIDER_UPDATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    provider._id,
    targetModel: 'LogisticsProvider',
    description: `Service zones updated for ${provider.companyName}`,
    metadata:    { serviceZones },
  });

  return updated;
};

// ─── uploadProviderDocument ───────────────────────────────────────────────────

const uploadProviderDocument = async (userId, fileBuffer, docType, actor) => {
  assertExists(fileBuffer, 'Document file');

  const provider = await ProviderRepo.findByUserId(userId);
  assertExists(provider, 'Logistics provider profile');

  const docCount = await ProviderRepo.countDocuments(provider._id);
  if (docCount >= 5) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Maximum 5 documents allowed. Delete an existing document first.');
  }

  const { url, publicId } = await uploadToCloudinary(fileBuffer, UPLOAD_FOLDERS.PROVIDER_DOC);
  const updated = await ProviderRepo.addDocument(provider._id, { docType, url, publicId });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.PROVIDER_DOCUMENT_UPLOADED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    provider._id,
    targetModel: 'LogisticsProvider',
    description: `Document uploaded (${docType}) for ${provider.companyName}`,
    metadata:    { docType },
  });

  return updated;
};

// ─── deleteProviderDocument ───────────────────────────────────────────────────

const deleteProviderDocument = async (userId, documentId, actor) => {
  const provider = await ProviderRepo.findByUserId(userId);
  assertExists(provider, 'Logistics provider profile');

  const result = await ProviderRepo.deleteDocument(provider._id, documentId);
  if (!result) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Document not found on this provider profile.');
  }

  deleteFromCloudinary(result.deletedDoc.public_id, 'raw').catch((err) => {
    logger.warn(`Failed to delete provider doc from Cloudinary: ${err.message}`);
  });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.PROVIDER_DOCUMENT_DELETED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    provider._id,
    targetModel: 'LogisticsProvider',
    description: `Document (${result.deletedDoc.doc_type}) deleted for ${provider.companyName}`,
    metadata:    { docType: result.deletedDoc.doc_type },
  });

  return result.provider;
};

// ─── getProviderById ──────────────────────────────────────────────────────────

const getProviderById = async (providerId) => {
  const provider = await ProviderRepo.findById(providerId, { withUser: true, withDocs: true });
  assertExists(provider, 'Logistics provider');
  return provider;
};

// ─── listProviders ────────────────────────────────────────────────────────────

const listProviders = async (query, requestingUserRole) => {
  const { page, limit, sort, order, verificationStatus, serviceZone, search } = query;
  const isAdmin = ADMIN_ROLES.includes(requestingUserRole);

  const opts = { page, limit, sort, order, serviceZone, search };

  if (isAdmin) {
    if (verificationStatus) {opts.verificationStatus = verificationStatus;}
  } else {
    opts.verificationStatus = 'VERIFIED';
    opts.isActive = true;
  }

  return ProviderRepo.list(opts);
};

// ─── approveProvider ──────────────────────────────────────────────────────────

const approveProvider = async (providerId, actor) => {
  const provider = await ProviderRepo.findById(providerId);
  assertExists(provider, 'Logistics provider');

  const providerOwnerId = typeof provider.userId === 'object'
    ? (provider.userId.id || provider.userId._id)
    : provider.userId;
  if (providerOwnerId && String(providerOwnerId) === String(actor._id)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Administrators cannot approve their own logistics provider profile.');
  }

  if (provider.verificationStatus === 'VERIFIED') {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'This provider is already verified.');
  }

  const updated = await ProviderRepo.updateById(providerId, {
    verificationStatus: 'VERIFIED',
    verifiedAt:         new Date(),
    verifiedBy:         actor._id,
    isActive:           true,
    rejectionReason:    '',
  });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.PROVIDER_VERIFIED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    providerId,
    targetModel: 'LogisticsProvider',
    description: `Admin ${actor.email} approved provider: ${provider.companyName}`,
    ipAddress:   actor._ipAddress,
    userAgent:   actor._userAgent,
  });

  return updated;
};

// ─── rejectProvider ───────────────────────────────────────────────────────────

const rejectProvider = async (providerId, reason, actor) => {
  const provider = await ProviderRepo.findById(providerId);
  assertExists(provider, 'Logistics provider');

  const providerOwnerId = typeof provider.userId === 'object'
    ? (provider.userId.id || provider.userId._id)
    : provider.userId;
  if (providerOwnerId && String(providerOwnerId) === String(actor._id)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Administrators cannot reject their own logistics provider profile.');
  }

  if (provider.verificationStatus === 'VERIFIED') {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'A verified provider cannot be rejected. Use suspend instead.');
  }

  const updated = await ProviderRepo.updateById(providerId, {
    verificationStatus: 'REJECTED',
    rejectionReason:    reason,
    isActive:           false,
  });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.PROVIDER_REJECTED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    providerId,
    targetModel: 'LogisticsProvider',
    description: `Admin ${actor.email} rejected provider: ${provider.companyName}`,
    metadata:    { reason },
    ipAddress:   actor._ipAddress,
    userAgent:   actor._userAgent,
  });

  return updated;
};

// ─── suspendProvider ──────────────────────────────────────────────────────────

const suspendProvider = async (providerId, reason, actor) => {
  const provider = await ProviderRepo.findById(providerId);
  assertExists(provider, 'Logistics provider');

  const providerOwnerId = typeof provider.userId === 'object'
    ? (provider.userId.id || provider.userId._id)
    : provider.userId;
  if (providerOwnerId && String(providerOwnerId) === String(actor._id)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Administrators cannot suspend their own logistics provider profile.');
  }

  if (provider.verificationStatus !== 'VERIFIED') {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Only verified providers can be suspended.');
  }

  const updated = await ProviderRepo.updateById(providerId, {
    verificationStatus: 'SUSPENDED',
    isActive:           false,
    rejectionReason:    reason || '',
  });

  AuditLogService.log({
    eventType:   AUDIT_EVENTS.PROVIDER_SUSPENDED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    providerId,
    targetModel: 'LogisticsProvider',
    description: `Admin ${actor.email} suspended provider: ${provider.companyName}`,
    metadata:    { reason },
    ipAddress:   actor._ipAddress,
    userAgent:   actor._userAgent,
  });

  return updated;
};

// ─── listPendingProviders ─────────────────────────────────────────────────────

const listPendingProviders = async (query) => {
  const { page = 1, limit = 20 } = query;
  return ProviderRepo.list({
    page,
    limit,
    sort:               'created_at',
    order:              'asc',
    verificationStatus: 'PENDING',
  });
};

module.exports = {
  createProvider,
  getMyProvider,
  updateProvider,
  updateServiceZones,
  uploadProviderDocument,
  deleteProviderDocument,
  getProviderById,
  listProviders,
  approveProvider,
  rejectProvider,
  suspendProvider,
  listPendingProviders,
};

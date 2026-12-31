'use strict';

/**
 * Invoice Service — PostgreSQL implementation (Phase 2B)
 *
 * Fully migrated to PostgreSQL authoritative persistence via InvoiceRepo.
 * Replaces legacy Mongoose models with PostgreSQL queries and transactions.
 */

const InvoiceRepo  = require('../../db/repositories/invoice.repository');
const TripRepo     = require('../../db/repositories/trip.repository');
const ProviderRepo = require('../../db/repositories/provider.repository');
const ApiError     = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { assertExists, assertOwnership, assertValidTransition } = require('../../utils/ownershipCheck');
const AuditLog         = require('../auditlog/auditlog.service');
const { AUDIT_EVENTS } = require('../../constants/auditEvents.constants');
const { INVOICE_STATUS, INVOICE_VALID_TRANSITIONS } = require('../../constants/invoiceStatus.constants');
const { TRIP_STATUS }  = require('../../constants/tripStatus.constants');
const { ADMIN_ROLES, ROLES } = require('../../constants/roles.constants');
const NotificationService = require('../notifications/notification.service');

// ─── Invoice number generator ─────────────────────────────────────────────────
const generateInvoiceNumber = () => {
  const ts   = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `INV-${ts}-${rand}`;
};

// ─── Calculate totals ──────────────────────────────────────────────────────────
const calcTotals = (lineItems, taxRate = 0) => {
  const subtotal    = lineItems.reduce((sum, li) => sum + li.quantity * li.unitPrice, 0);
  const taxAmount   = Math.round((subtotal * taxRate / 100) * 100) / 100;
  const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;
  return { subtotal: Math.round(subtotal * 100) / 100, taxAmount, totalAmount };
};

// ─── createInvoice ────────────────────────────────────────────────────────────
const createInvoice = async (data, actor) => {
  // Resolve logistics provider profile from PostgreSQL
  const provider = await ProviderRepo.findByUserId(actor._id);
  if (!provider && !ADMIN_ROLES.includes(actor.role)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Only verified logistics providers may create invoices.');
  }

  // Read trip from PostgreSQL
  const trip = await TripRepo.findById(data.tripId);
  assertExists(trip, 'Trip');

  if (trip.status !== TRIP_STATUS.DELIVERED) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Invoices can only be created for DELIVERED trips. Current status: ${trip.status}.`
    );
  }

  if (!ADMIN_ROLES.includes(actor.role)) {
    const tripProviderId = String(trip.providerId?._id || trip.providerId?.id || trip.providerId);
    const actorProviderId = String(provider._id || provider.id);
    if (!provider || tripProviderId !== actorProviderId) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. This trip does not belong to your provider profile.');
    }
  }

  // One invoice per trip
  const existingByTrip = await InvoiceRepo.findByTripId(data.tripId);
  if (existingByTrip) {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'An invoice already exists for this trip.');
  }

  // One invoice per booking (if trip is linked to a booking)
  if (trip.bookingId) {
    const existingByBooking = await InvoiceRepo.findByBookingId(String(trip.bookingId));
    if (existingByBooking) {
      throw new ApiError(HTTP_STATUS.CONFLICT, 'An invoice already exists for this booking.');
    }
  }

  const lineItems = data.lineItems.map((li) => ({
    ...li,
    total: Math.round(li.quantity * li.unitPrice * 100) / 100,
  }));

  const taxRate = data.taxRate ?? 0;
  const { subtotal, taxAmount, totalAmount } = calcTotals(lineItems, taxRate);

  const effectiveProviderId = provider
    ? (provider._id || provider.id)
    : String(trip.providerId?._id || trip.providerId?.id || trip.providerId);

  const invoice = await InvoiceRepo.create({
    tripId:        data.tripId,
    bookingId:     trip.bookingId ? String(trip.bookingId) : null,
    requestId:     trip.requestId ? String(trip.requestId) : null,
    farmerId:      String(trip.farmerId?._id || trip.farmerId?.id || trip.farmerId),
    providerId:    String(effectiveProviderId),
    invoiceNumber: generateInvoiceNumber(),
    lineItems,
    subtotal,
    taxRate,
    taxAmount,
    totalAmount,
    currency:      data.currency || 'INR',
    dueDate:       data.dueDate ? new Date(data.dueDate) : null,
    notes:         data.notes || '',
    status:        INVOICE_STATUS.DRAFT,
  });

  AuditLog.log({
    eventType:   AUDIT_EVENTS.INVOICE_GENERATED,
    actorId:     actor._id,
    actorRole:   actor.role,
    targetId:    invoice._id || invoice.id,
    targetModel: 'Invoice',
    description: `Invoice ${invoice.invoiceNumber} created for trip ${data.tripId} by ${actor.email}`,
    metadata:    { totalAmount: invoice.totalAmount, currency: invoice.currency },
    ipAddress:   actor._ipAddress,
  });

  try {
    const { getIO } = require('../../config/socket');
    const io = getIO();
    const targetUserId = invoice.farmerId?._id || invoice.farmerId?.id || invoice.farmerId;
    io.to(`user:${targetUserId}`).emit('invoice:created', {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      tripId: invoice.tripId,
      totalAmount: invoice.totalAmount,
    });
  } catch (_err) {
    // Socket emit is best-effort
  }

  return invoice;
};

// ─── getInvoiceById ───────────────────────────────────────────────────────────
const getInvoiceById = async (invoiceId, actor) => {
  const invoice = await InvoiceRepo.findById(invoiceId);
  assertExists(invoice, 'Invoice');

  if (!actor) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required.');
  }

  if (!ADMIN_ROLES.includes(actor.role)) {
    const farmerIdStr = String(invoice.farmerId?._id || invoice.farmerId?.id || invoice.farmerId);
    const isFarmer = farmerIdStr === String(actor._id);

    let isProvider = false;
    if ([ROLES.AGENT, ROLES.LOGISTICS_PROVIDER].includes(actor.role)) {
      const lp = await ProviderRepo.findByUserId(actor._id);
      const providerIdStr = String(invoice.providerId?._id || invoice.providerId?.id || invoice.providerId);
      isProvider = !!lp && providerIdStr === String(lp._id || lp.id);
    }

    if (!isFarmer && !isProvider) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. You are not a party to this invoice.');
    }
  }

  return invoice;
};

// ─── listInvoices ─────────────────────────────────────────────────────────────
const listInvoices = async (query, actor) => {
  const { page, limit, sort, order, status, tripId, bookingId, requestId } = query;
  const filter = {};

  if (!ADMIN_ROLES.includes(actor.role)) {
    if ([ROLES.AGENT, ROLES.LOGISTICS_PROVIDER].includes(actor.role)) {
      const lp = await ProviderRepo.findByUserId(actor._id);
      if (!lp) {
        return {
          data: [],
          pagination: {
            currentPage: 1,
            totalPages: 0,
            totalRecords: 0,
            limit,
            hasNextPage: false,
            hasPrevPage: false,
          },
        };
      }
      filter.providerId = String(lp._id || lp.id);
    } else {
      filter.farmerId = String(actor._id);
    }
  } else {
    if (query.farmerId) {filter.farmerId = query.farmerId;}
    if (query.providerId) {filter.providerId = query.providerId;}
  }

  if (status) {filter.status = status;}
  if (tripId) {filter.tripId = tripId;}
  if (bookingId) {filter.bookingId = bookingId;}
  if (requestId) {filter.requestId = requestId;}

  return InvoiceRepo.list(filter, {
    page,
    limit,
    sort: sort || 'created_at',
    order: order || 'desc',
  });
};

// ─── updateInvoice ────────────────────────────────────────────────────────────
const updateInvoice = async (invoiceId, updates, actor) => {
  const invoice = await InvoiceRepo.findById(invoiceId);
  assertExists(invoice, 'Invoice');

  if (!ADMIN_ROLES.includes(actor.role)) {
    const lp = await ProviderRepo.findByUserId(actor._id);
    if (!lp) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'No provider profile found.');
    }
    assertOwnership(invoice.providerId, String(lp._id || lp.id), 'Invoice');
  }

  if (invoice.status !== INVOICE_STATUS.DRAFT) {
    throw new ApiError(HTTP_STATUS.UNPROCESSABLE_ENTITY, 'Only DRAFT invoices may be edited.');
  }

  const fieldsToUpdate = {};
  if (updates.lineItems) {
    fieldsToUpdate.lineItems = updates.lineItems.map((li) => ({
      ...li,
      total: Math.round(li.quantity * li.unitPrice * 100) / 100,
    }));
    const taxRate = updates.taxRate ?? invoice.taxRate;
    const { subtotal, taxAmount, totalAmount } = calcTotals(fieldsToUpdate.lineItems, taxRate);
    fieldsToUpdate.subtotal    = subtotal;
    fieldsToUpdate.taxRate     = taxRate;
    fieldsToUpdate.taxAmount   = taxAmount;
    fieldsToUpdate.totalAmount = totalAmount;
  } else if (updates.taxRate !== undefined) {
    const { subtotal, taxAmount, totalAmount } = calcTotals(invoice.lineItems, updates.taxRate);
    fieldsToUpdate.taxRate     = updates.taxRate;
    fieldsToUpdate.taxAmount   = taxAmount;
    fieldsToUpdate.totalAmount = totalAmount;
    fieldsToUpdate.subtotal    = subtotal;
  }

  if (updates.dueDate !== undefined) {fieldsToUpdate.dueDate = new Date(updates.dueDate);}
  if (updates.notes !== undefined) {fieldsToUpdate.notes = updates.notes;}

  const updated = await InvoiceRepo.update(invoiceId, fieldsToUpdate);

  AuditLog.log({
    eventType: AUDIT_EVENTS.INVOICE_UPDATED,
    actorId: actor._id,
    actorRole: actor.role,
    targetId: updated._id || updated.id,
    targetModel: 'Invoice',
    description: `Invoice ${updated.invoiceNumber} updated by ${actor.email}`,
    ipAddress: actor._ipAddress,
  });

  return updated;
};

// ─── updateInvoiceStatus ──────────────────────────────────────────────────────
const updateInvoiceStatus = async (invoiceId, { status, disputeReason, paidAt }, actor) => {
  const invoice = await InvoiceRepo.findById(invoiceId);
  assertExists(invoice, 'Invoice');

  if (!actor) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required.');
  }

  if (!ADMIN_ROLES.includes(actor.role)) {
    const lp = await ProviderRepo.findByUserId(actor._id);
    const providerIdStr = String(invoice.providerId?._id || invoice.providerId?.id || invoice.providerId);
    const isProvider = !!lp && providerIdStr === String(lp._id || lp.id);
    const farmerIdStr = String(invoice.farmerId?._id || invoice.farmerId?.id || invoice.farmerId);
    const isFarmer = farmerIdStr === String(actor._id);

    if (isFarmer && ![INVOICE_STATUS.PAID, INVOICE_STATUS.DISPUTED].includes(status)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Shippers may only mark invoices as PAID or DISPUTED.');
    }
    if (isProvider && ![INVOICE_STATUS.ISSUED, INVOICE_STATUS.OVERDUE, INVOICE_STATUS.CANCELLED].includes(status)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Providers may only transition invoices to ISSUED, OVERDUE, or CANCELLED.');
    }
    if (!isProvider && !isFarmer) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access denied. You are not a party to this invoice.');
    }
  }

  assertValidTransition(invoice.status, status, INVOICE_VALID_TRANSITIONS, 'Invoice');

  const updated = await InvoiceRepo.updateStatusTx(invoiceId, status, { disputeReason, paidAt });

  AuditLog.log({
    eventType: AUDIT_EVENTS.INVOICE_STATUS_CHANGED,
    actorId: actor._id,
    actorRole: actor.role,
    targetId: updated._id || updated.id,
    targetModel: 'Invoice',
    description: `Invoice ${updated.invoiceNumber} status changed to ${status} by ${actor.email}`,
    ipAddress: actor._ipAddress,
  });

  try {
    const { getIO } = require('../../config/socket');
    const io = getIO();
    const targetUserId = [ROLES.AGENT, ROLES.LOGISTICS_PROVIDER].includes(actor.role)
      ? (updated.farmerId?._id || updated.farmerId?.id || updated.farmerId)
      : (updated.providerId?._id || updated.providerId?.id || updated.providerId);

    io.to(`user:${targetUserId}`).emit('invoice:status_changed', {
      invoiceId: updated.id,
      invoiceNumber: updated.invoiceNumber,
      status: updated.status,
    });
  } catch (_err) {
    // Socket emit is best-effort
  }

  // Trigger push notification if transitioning to ISSUED or PAID
  if (status === INVOICE_STATUS.ISSUED) {
    const targetUserId = updated.farmerId?._id || updated.farmerId?.id || updated.farmerId;
    NotificationService.sendPushNotification(targetUserId, {
      title: 'Invoice Issued',
      body: `Invoice ${updated.invoiceNumber} for ₹${updated.totalAmount} has been issued.`,
      data: { type: 'INVOICE_ISSUED', invoiceId: updated.id },
    }).catch(() => {});
  } else if (status === INVOICE_STATUS.PAID) {
    // Notify provider user if available
    const lp = await ProviderRepo.findById(updated.providerId?._id || updated.providerId?.id || updated.providerId);
    if (lp?.userId) {
      NotificationService.sendPushNotification(lp.userId, {
        title: 'Invoice Paid',
        body: `Payment received for invoice ${updated.invoiceNumber} (₹${updated.totalAmount}).`,
        data: { type: 'INVOICE_PAID', invoiceId: updated.id },
      }).catch(() => {});
    }
  }

  return updated;
};

// ─── uploadPod ────────────────────────────────────────────────────────────────
const uploadPod = async (invoiceId, podUrl, actor) => {
  const invoice = await InvoiceRepo.findById(invoiceId);
  assertExists(invoice, 'Invoice');

  if (!ADMIN_ROLES.includes(actor.role)) {
    const lp = await ProviderRepo.findByUserId(actor._id);
    const providerIdStr = String(invoice.providerId?._id || invoice.providerId?.id || invoice.providerId);
    if (!lp || providerIdStr !== String(lp._id || lp.id)) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Only the logistics provider may upload proof of delivery.');
    }
  }

  const updated = await InvoiceRepo.update(invoiceId, {
    podUrl,
    podUploadedAt: new Date(),
  });

  AuditLog.log({
    eventType: AUDIT_EVENTS.POD_UPLOADED,
    actorId: actor._id,
    actorRole: actor.role,
    targetId: updated._id || updated.id,
    targetModel: 'Invoice',
    description: `Proof of delivery uploaded for invoice ${updated.invoiceNumber}`,
    ipAddress: actor._ipAddress,
  });

  return updated;
};

module.exports = {
  createInvoice,
  getInvoiceById,
  listInvoices,
  updateInvoice,
  updateInvoiceStatus,
  uploadPod,
};

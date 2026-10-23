'use strict';

/**
 * Logistics Provider Type Constants
 * Distinguishes the three categories of providers on the platform.
 */
const PROVIDER_TYPES = Object.freeze({
  LOGISTICS_COMPANY: 'LOGISTICS_COMPANY', // Formal registered company with fleet
  FLEET_OPERATOR:    'FLEET_OPERATOR',    // Smaller operator — owns multiple vehicles
  INDIVIDUAL_OWNER:  'INDIVIDUAL_OWNER',  // Single owner-operator
});

const ALL_PROVIDER_TYPES = Object.freeze(Object.values(PROVIDER_TYPES));

/**
 * Verification lifecycle for logistics providers.
 * Every status change creates an audit log entry.
 */
const PROVIDER_VERIFICATION_STATUS = Object.freeze({
  PENDING:   'PENDING',   // Awaiting admin review
  VERIFIED:  'VERIFIED',  // Approved — can accept shipments
  REJECTED:  'REJECTED',  // Rejected — rejection reason stored on document
  SUSPENDED: 'SUSPENDED', // Temporarily disabled by admin
});

const ALL_PROVIDER_VERIFICATION_STATUSES = Object.freeze(
  Object.values(PROVIDER_VERIFICATION_STATUS)
);

/**
 * Document types accepted from logistics providers.
 */
const PROVIDER_DOC_TYPES = Object.freeze({
  REGISTRATION_CERT: 'REGISTRATION_CERT',
  GST_CERT:          'GST_CERT',
  PAN_CARD:          'PAN_CARD',
  OTHER:             'OTHER',
});

const ALL_PROVIDER_DOC_TYPES = Object.freeze(Object.values(PROVIDER_DOC_TYPES));

module.exports = {
  PROVIDER_TYPES,
  ALL_PROVIDER_TYPES,
  PROVIDER_VERIFICATION_STATUS,
  ALL_PROVIDER_VERIFICATION_STATUSES,
  PROVIDER_DOC_TYPES,
  ALL_PROVIDER_DOC_TYPES,
};

'use strict';

/**
 * Quotation Status Constants
 *
 * A Quotation flows through these statuses:
 *
 *   PENDING   → Provider submitted; awaiting shipper response.
 *   ACCEPTED  → Shipper accepted; only one can be accepted per request.
 *   REJECTED  → Shipper rejected.
 *   WITHDRAWN → Provider withdrew before a decision was made.
 *   EXPIRED   → Auto-expired (set by a scheduled job or on-read; not implemented here).
 *
 * Terminal statuses: ACCEPTED, REJECTED, WITHDRAWN, EXPIRED.
 * Only PENDING quotations can be WITHDRAWN by the provider.
 * Only PENDING quotations can be ACCEPTED or REJECTED by the shipper.
 */

const QUOTATION_STATUS = Object.freeze({
  PENDING:   'PENDING',
  ACCEPTED:  'ACCEPTED',
  REJECTED:  'REJECTED',
  WITHDRAWN: 'WITHDRAWN',
  EXPIRED:   'EXPIRED',
});

/**
 * Valid status transitions for assertValidTransition().
 *
 * Key   = current status
 * Value = array of statuses the entity may transition INTO
 */
const QUOTATION_VALID_TRANSITIONS = Object.freeze({
  [QUOTATION_STATUS.PENDING]:   [
    QUOTATION_STATUS.ACCEPTED,
    QUOTATION_STATUS.REJECTED,
    QUOTATION_STATUS.WITHDRAWN,
    QUOTATION_STATUS.EXPIRED,
  ],
  [QUOTATION_STATUS.ACCEPTED]:  [],  // terminal
  [QUOTATION_STATUS.REJECTED]:  [],  // terminal
  [QUOTATION_STATUS.WITHDRAWN]: [],  // terminal
  [QUOTATION_STATUS.EXPIRED]:   [],  // terminal
});

const ALL_QUOTATION_STATUSES = Object.freeze(Object.values(QUOTATION_STATUS));

module.exports = { QUOTATION_STATUS, QUOTATION_VALID_TRANSITIONS, ALL_QUOTATION_STATUSES };

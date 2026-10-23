'use strict';

const REQUEST_STATUS = Object.freeze({
  DRAFT:     'DRAFT',     // Saved but not submitted
  OPEN:      'OPEN',      // Submitted — awaiting matching/booking
  MATCHED:   'MATCHED',   // Recommendation returned to farmer
  BOOKED:    'BOOKED',    // Vehicle allocated, booking confirmed
  IN_TRANSIT:'IN_TRANSIT',// Trip underway
  DELIVERED: 'DELIVERED', // Delivery confirmed
  CANCELLED: 'CANCELLED', // Cancelled by farmer or system
  EXPIRED:   'EXPIRED',   // Deadline passed without booking
});

const REQUEST_VALID_TRANSITIONS = Object.freeze({
  [REQUEST_STATUS.DRAFT]:      [REQUEST_STATUS.OPEN, REQUEST_STATUS.CANCELLED],
  [REQUEST_STATUS.OPEN]:       [REQUEST_STATUS.MATCHED, REQUEST_STATUS.BOOKED, REQUEST_STATUS.CANCELLED, REQUEST_STATUS.EXPIRED],
  [REQUEST_STATUS.MATCHED]:    [REQUEST_STATUS.BOOKED, REQUEST_STATUS.OPEN, REQUEST_STATUS.CANCELLED],
  [REQUEST_STATUS.BOOKED]:     [REQUEST_STATUS.IN_TRANSIT, REQUEST_STATUS.CANCELLED],
  [REQUEST_STATUS.IN_TRANSIT]: [REQUEST_STATUS.DELIVERED],
  [REQUEST_STATUS.DELIVERED]:  [],
  [REQUEST_STATUS.CANCELLED]:  [],
  [REQUEST_STATUS.EXPIRED]:    [],
});

const ALL_REQUEST_STATUSES = Object.freeze(Object.values(REQUEST_STATUS));

module.exports = { REQUEST_STATUS, REQUEST_VALID_TRANSITIONS, ALL_REQUEST_STATUSES };

'use strict';

const BOOKING_STATUS = Object.freeze({
  PENDING:    'PENDING',    // Created — awaiting provider confirmation
  CONFIRMED:  'CONFIRMED',  // Provider accepted
  REJECTED:   'REJECTED',   // Provider rejected
  CANCELLED:  'CANCELLED',  // Cancelled by farmer or admin
  COMPLETED:  'COMPLETED',  // Trip delivered, booking closed
});

const BOOKING_VALID_TRANSITIONS = Object.freeze({
  [BOOKING_STATUS.PENDING]:   [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.REJECTED, BOOKING_STATUS.CANCELLED],
  [BOOKING_STATUS.CONFIRMED]: [BOOKING_STATUS.COMPLETED, BOOKING_STATUS.CANCELLED],
  [BOOKING_STATUS.REJECTED]:  [],
  [BOOKING_STATUS.CANCELLED]: [],
  [BOOKING_STATUS.COMPLETED]: [],
});

const ALL_BOOKING_STATUSES = Object.freeze(Object.values(BOOKING_STATUS));

module.exports = { BOOKING_STATUS, BOOKING_VALID_TRANSITIONS, ALL_BOOKING_STATUSES };

'use strict';

const CROP_CATEGORIES = Object.freeze({
  GRAIN:       'GRAIN',
  VEGETABLE:   'VEGETABLE',
  FRUIT:       'FRUIT',
  DAIRY:       'DAIRY',
  SPICE:       'SPICE',
  OILSEED:     'OILSEED',
  PULSE:       'PULSE',
  OTHER:       'OTHER',
});

const PERISHABILITY_LEVELS = Object.freeze({
  LOW:      'LOW',       // Grains, pulses — days/weeks
  MEDIUM:   'MEDIUM',    // Vegetables, spices — 1–3 days
  HIGH:     'HIGH',      // Fruits, leafy veg — hours to 1 day
  CRITICAL: 'CRITICAL',  // Dairy, fresh produce — hours
});

const ALL_CROP_CATEGORIES    = Object.freeze(Object.values(CROP_CATEGORIES));
const ALL_PERISHABILITY_LEVELS = Object.freeze(Object.values(PERISHABILITY_LEVELS));

// Whether a perishability level typically requires refrigeration
const REQUIRES_REFRIGERATION = Object.freeze({
  [PERISHABILITY_LEVELS.LOW]:      false,
  [PERISHABILITY_LEVELS.MEDIUM]:   false,
  [PERISHABILITY_LEVELS.HIGH]:     false,
  [PERISHABILITY_LEVELS.CRITICAL]: true,
});

module.exports = {
  CROP_CATEGORIES,
  PERISHABILITY_LEVELS,
  ALL_CROP_CATEGORIES,
  ALL_PERISHABILITY_LEVELS,
  REQUIRES_REFRIGERATION,
};

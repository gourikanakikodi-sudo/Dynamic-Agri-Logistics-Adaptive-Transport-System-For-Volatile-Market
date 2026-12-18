
'use strict';

const {
  VEHICLE_TYPES,
  VEHICLE_BASE_RATES,
} = require('../constants/vehicleTypes.constants');

const BASE_FARE = 100;

const calculateFare = (distanceKm, vehicleType, quantityTonnes = 1, configuredRate) => {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    throw new Error('Distance must be greater than zero.');
  }

  if (!Number.isFinite(quantityTonnes) || quantityTonnes <= 0) {
    throw new Error('Cargo quantity must be greater than zero.');
  }

  if (!Object.values(VEHICLE_TYPES).includes(vehicleType)) {
    throw new Error('Unsupported vehicle type.');
  }

  const rate = Number.isFinite(configuredRate) && configuredRate > 0
    ? configuredRate
    : VEHICLE_BASE_RATES[vehicleType];
  const distanceCharge = distanceKm * rate * quantityTonnes;

  return {
    distanceKm,
    vehicleType,
    quantityTonnes,
    baseFare: BASE_FARE,
    ratePerKmPerTonne: rate,
    distanceCharge: Number(distanceCharge.toFixed(2)),
    totalFare: Number((BASE_FARE + distanceCharge).toFixed(2)),
    currency: 'INR',
  };
};

module.exports = { calculateFare };

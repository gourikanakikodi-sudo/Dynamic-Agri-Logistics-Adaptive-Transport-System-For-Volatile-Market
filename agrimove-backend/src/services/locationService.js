'use strict';

const { pgPool } = require('../config/postgres');

const CACHE_TTL_MS = 30 * 60 * 1000;
const MIN_GEOCODE_INTERVAL_MS = 1100;
const cache = new Map();
let nextGeocodeAt = 0;
let geocodeQueue = Promise.resolve();

const isValidCoordinates = (coordinates) =>
  Array.isArray(coordinates) &&
  coordinates.length === 2 &&
  coordinates.every(Number.isFinite) &&
  coordinates[0] >= -180 && coordinates[0] <= 180 &&
  coordinates[1] >= -90 && coordinates[1] <= 90;

const normalizeAddress = (address) => address.trim().replace(/\s+/g, ' ').toLowerCase();

const fromLocationCatalogue = async (address) => {
  const normalizedAddress = normalizeAddress(address);
  const { rows } = await pgPool.query(
    `SELECT longitude AS lng, latitude AS lat
       FROM location_catalogue
      WHERE normalized_name = $1 OR $1 = ANY(aliases)
      LIMIT 1`,
    [normalizedAddress]
  );
  if (!rows[0]) {return null;}
  const coordinates = [Number(rows[0].lng), Number(rows[0].lat)];
  return isValidCoordinates(coordinates) ? coordinates : null;
};

const geocodeAddressNow = async (address) => {
  const now = Date.now();
  const cached = cache.get(normalizeAddress(address));
  if (cached && cached.expiresAt > now) {return cached.coordinates;}

  const waitMs = Math.max(0, nextGeocodeAt - now);
  if (waitMs) {await new Promise((resolve) => setTimeout(resolve, waitMs));}
  nextGeocodeAt = Date.now() + MIN_GEOCODE_INTERVAL_MS;

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', address);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');
  const response = await fetch(url, {
    headers: { 'User-Agent': 'AgriMove/1.0 location lookup' },
    signal: globalThis.AbortSignal.timeout(8000),
  });
  if (!response.ok) {throw new Error(`Geocoding service returned ${response.status}.`);}

  const results = await response.json();
  const match = Array.isArray(results) ? results[0] : null;
  const coordinates = match
    ? [Number(match.lon), Number(match.lat)]
    : null;
  if (!isValidCoordinates(coordinates)) {return null;}

  cache.set(normalizeAddress(address), {
    coordinates,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
  return coordinates;
};

const geocodeAddress = (address) => {
  const lookup = geocodeQueue.then(() => geocodeAddressNow(address));
  geocodeQueue = lookup.catch(() => undefined);
  return lookup;
};

const resolveLocation = async (location) => {
  if (!location || typeof location.address !== 'string' || !location.address.trim()) {
    throw new Error('Enter a location to resolve its coordinates.');
  }

  if (location.coordinates !== undefined) {
    if (!isValidCoordinates(location.coordinates)) {
      throw new Error('Coordinates must be [longitude, latitude] within valid ranges.');
    }
    return { ...location, address: location.address.trim(), coordinates: location.coordinates };
  }

  const address = location.address.trim();
  const cacheKey = normalizeAddress(address);
  const cached = cache.get(cacheKey);
  let coordinates = cached && cached.expiresAt > Date.now()
    ? cached.coordinates
    : await fromLocationCatalogue(address);
  if (!coordinates) {
    try {
      coordinates = await geocodeAddress(address);
    } catch {
      throw new Error(`Could not resolve "${address}". Location lookup is unavailable; check the location and try again.`);
    }
  }
  if (!coordinates) {
    throw new Error(`Could not resolve "${address}". Enter a more specific location and try again.`);
  }
  cache.set(cacheKey, { coordinates, expiresAt: Date.now() + CACHE_TTL_MS });
  return { ...location, address, coordinates };
};

module.exports = { resolveLocation, isValidCoordinates };

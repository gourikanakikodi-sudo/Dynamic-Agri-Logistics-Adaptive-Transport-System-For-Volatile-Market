
'use strict';

const haversineKm = (lat1, lng1, lat2, lng2) => {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) *
      Math.cos(radians(lat2)) *
      Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const coordinatesOf = (location) => {
  const coordinates = location?.coordinates;
  if (
    !Array.isArray(coordinates) ||
    coordinates.length !== 2 ||
    !coordinates.every(Number.isFinite)
  ) {
    return null;
  }
  const [lng, lat] = coordinates;
  if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return null;
  return { lat, lng };
};

const approximateFromCoordinates = (pickup, destination) => {
  const origin = coordinatesOf(pickup);
  const target = coordinatesOf(destination);
  if (!origin || !target) return null;
  const distanceKm = haversineKm(origin.lat, origin.lng, target.lat, target.lng);
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return null;
  return {
    distanceKm: Number(distanceKm.toFixed(2)),
    duration: null,
    distanceSource: 'HAVERSINE_APPROXIMATE',
    distanceApproximate: true,
  };
};

const getRoadDistanceKm = async (pickup, destination) => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;

  if (!apiKey) {
    const fallback = approximateFromCoordinates(pickup, destination);
    if (fallback) return fallback;
    throw new Error(
      'Google Maps Routes API key is not configured and valid coordinates are unavailable for approximate distance.'
    );
  }

  const getWaypoint = (location) => {
    if (typeof location?.address === 'string' && location.address.trim()) {
      return { address: location.address.trim() };
    }

    const coordinates = location?.coordinates;

    if (
      !Array.isArray(coordinates) ||
      coordinates.length !== 2 ||
      !coordinates.every(Number.isFinite)
    ) {
      throw new Error('Valid pickup and destination coordinates are required.');
    }

    // Your validator stores [longitude, latitude].
    const [longitude, latitude] = coordinates;

    if (
      longitude < -180 || longitude > 180 ||
      latitude < -90 || latitude > 90
    ) {
      throw new Error('Invalid coordinates.');
    }

    return {
      location: {
        latLng: {
          latitude,
          longitude,
        },
      },
    };
  };

  const origin = getWaypoint(pickup);
  const target = getWaypoint(destination);

  try {
    const response = await fetch(
      'https://routes.googleapis.com/directions/v2:computeRoutes',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
        },
        body: JSON.stringify({
          origin,
          destination: target,
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_UNAWARE',
        }),
      }
    );

    if (!response.ok) {
      throw new Error(`Route API failed with status ${response.status}.`);
    }

    const result = await response.json();
    const route = result.routes?.[0];

    if (!route || !Number.isFinite(route.distanceMeters)) {
      throw new Error('No driving route was found.');
    }

    return {
      distanceKm: Number((route.distanceMeters / 1000).toFixed(2)),
      duration: route.duration ?? null,
      distanceSource: 'GOOGLE_ROUTES',
      distanceApproximate: false,
    };
  } catch (error) {
    const fallback = approximateFromCoordinates(pickup, destination);
    if (fallback) return fallback;
    throw new Error(
      `${error.message} Valid pickup and destination coordinates are required for approximate fallback.`
    );
  }
};

module.exports = { getRoadDistanceKm, haversineKm };


'use strict';

const getRoadDistanceKm = async (pickup, destination) => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;

  if (!apiKey) {
    throw new Error('Google Maps Routes API key is not configured.');
  }

  const getCoordinates = (location) => {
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

    return { longitude, latitude };
  };

  const origin = getCoordinates(pickup);
  const target = getCoordinates(destination);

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
        origin: {
          location: {
            latLng: {
              latitude: origin.latitude,
              longitude: origin.longitude,
            },
          },
        },
        destination: {
          location: {
            latLng: {
              latitude: target.latitude,
              longitude: target.longitude,
            },
          },
        },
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
  };
};

module.exports = { getRoadDistanceKm };

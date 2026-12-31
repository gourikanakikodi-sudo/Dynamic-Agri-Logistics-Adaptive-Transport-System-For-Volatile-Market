'use strict';

const request = require('supertest');
const app = require('../../src/app');
const CropRepo = require('../../src/db/repositories/crop.repository');
const { createTestUser, authHeader } = require('../helpers/auth.helper');
const { pgPool } = require('../../src/config/postgres');

describe('transport request coordinates', () => {
  let user;
  let token;
  let crop;
  let createdRequestId;

  beforeAll(async () => {
    ({ user, accessToken: token } = await createTestUser(app, { role: 'AGENT' }));
    crop = await CropRepo.create({
      name: `Coordinate Test Crop ${Date.now()}`,
      category: 'VEGETABLE',
      perishabilityLevel: 'MEDIUM',
      shelfLifeHours: 72,
      requiresRefrigeration: false,
      isActive: true,
    });
  });

  afterAll(async () => {
    if (createdRequestId) {
      await pgPool.query('DELETE FROM transport_requests WHERE id=$1', [createdRequestId]);
    }
    if (user?.id) {
      await pgPool.query('DELETE FROM audit_logs WHERE actor_id=$1', [user.id]);
      await pgPool.query('DELETE FROM users WHERE id=$1', [user.id]);
    }
    if (crop?.id) {await pgPool.query('DELETE FROM crops WHERE id=$1', [crop.id]);}
  });

  it('requires, stores and reuses [longitude, latitude] coordinates and quotes by Haversine without Routes', async () => {
    const auth = { Authorization: authHeader(token) };
    const requestData = {
      cropId: crop.id,
      quantityTonnes: 1,
      pickupLocation: { address: 'Coordinate Test Farm', coordinates: [76.64, 12.3] },
      destination: { address: 'Coordinate Test Market', coordinates: [77.55, 13.023] },
      requestedPickupTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      deliveryDeadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
    };

    const missingCoordinates = await request(app)
      .post('/api/v1/transport-requests')
      .set(auth)
      .send({
        ...requestData,
        pickupLocation: { address: requestData.pickupLocation.address },
      });
    expect(missingCoordinates.status).toBe(400);

    const created = await request(app)
      .post('/api/v1/transport-requests')
      .set(auth)
      .send(requestData);
    expect(created.status).toBe(201);
    createdRequestId = created.body.data.request.id;

    const saved = await pgPool.query(
      'SELECT pickup_lng,pickup_lat,destination_lng,destination_lat FROM transport_requests WHERE id=$1',
      [createdRequestId]
    );
    expect(saved.rows[0]).toEqual({
      pickup_lng: 76.64,
      pickup_lat: 12.3,
      destination_lng: 77.55,
      destination_lat: 13.023,
    });

    const resolved = await request(app)
      .post('/api/v1/transport-requests/resolve-location')
      .set(auth)
      .send({ address: requestData.pickupLocation.address });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.location.coordinates).toEqual([76.64, 12.3]);

    const priorApiKey = process.env.GOOGLE_MAPS_API_KEY;
    delete process.env.GOOGLE_MAPS_API_KEY;
    try {
      const quote = await request(app)
        .post('/api/v1/transport-requests/quote')
        .set(auth)
        .send({
          quantityTonnes: 1,
          preferredVehicleType: 'TRUCK',
          pickupLocation: requestData.pickupLocation,
          destination: requestData.destination,
        });
      expect(quote.status).toBe(200);
      expect(quote.body.data.quote.distanceSource).toBe('HAVERSINE_APPROXIMATE');
      expect(quote.body.data.quote.totalFare).toBeGreaterThan(0);
    } finally {
      if (priorApiKey !== undefined) {process.env.GOOGLE_MAPS_API_KEY = priorApiKey;}
    }
  });
});

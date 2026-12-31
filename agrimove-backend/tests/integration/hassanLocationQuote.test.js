'use strict';

const request = require('supertest');
const app = require('../../src/app');
const { createTestUser, authHeader } = require('../helpers/auth.helper');
const { pgPool } = require('../../src/config/postgres');

describe('Hassan location catalogue and freight quote', () => {
  let user;
  let token;

  beforeAll(async () => {
    ({ user, accessToken: token } = await createTestUser(app, { role: 'AGENT' }));
  });

  afterAll(async () => {
    if (user?.id) {
      await pgPool.query('DELETE FROM audit_logs WHERE actor_id=$1', [user.id]);
      await pgPool.query('DELETE FROM users WHERE id=$1', [user.id]);
    }
  });

  it('resolves Hassan from PostgreSQL and calculates an 1800 kg Potato pickup quote', async () => {
    const auth = { Authorization: authHeader(token) };
    const { rows } = await pgPool.query(
      `SELECT longitude, latitude FROM location_catalogue
        WHERE normalized_name = 'hassan, karnataka'`
    );
    expect(rows).toHaveLength(1);
    expect([Number(rows[0].longitude), Number(rows[0].latitude)])
      .toEqual([76.1028972, 13.0097111]);

    const resolved = await request(app)
      .post('/api/v1/transport-requests/resolve-location')
      .set(auth)
      .send({ address: 'Hassan, Karnataka' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.location.coordinates).toEqual([76.1028972, 13.0097111]);

    const previousApiKey = process.env.GOOGLE_MAPS_API_KEY;
    delete process.env.GOOGLE_MAPS_API_KEY;
    try {
      const quote = await request(app)
        .post('/api/v1/transport-requests/quote')
        .set(auth)
        .send({
          quantityTonnes: 1.8,
          preferredVehicleType: 'PICKUP_VAN',
          pickupLocation: { address: 'Hassan, Karnataka', coordinates: resolved.body.data.location.coordinates },
          destination: { address: 'Bengaluru Fresh Produce Hub', coordinates: [77.55, 13.023] },
        });
      expect(quote.status).toBe(200);
      expect(quote.body.data.quote.distanceSource).toBe('HAVERSINE_APPROXIMATE');
      expect(quote.body.data.quote.distanceKm).toBeGreaterThan(0);
      expect(quote.body.data.quote.quantityTonnes).toBe(1.8);
      expect(quote.body.data.quote.vehicleType).toBe('PICKUP_VAN');
      expect(quote.body.data.quote.totalFare).toBeGreaterThan(0);
    } finally {
      if (previousApiKey !== undefined) {process.env.GOOGLE_MAPS_API_KEY = previousApiKey;}
    }
  });
});

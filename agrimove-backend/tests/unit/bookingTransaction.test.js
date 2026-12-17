'use strict';

/**
 * Unit Tests — Booking Transaction Helpers
 *
 * Tests the transaction-aware repository methods added in Phase 3:
 *   - VehicleRepo.reserveForBooking(vehicleId, client)
 *   - VehicleRepo.releaseFromBooking(vehicleId, client)
 *   - BookingRepo.create(data, client)       — accepts optional client
 *   - TRRepo.updateById(id, fields, client)  — accepts optional client
 *
 * Uses real PostgreSQL (agrimove_test) so the FOR UPDATE lock path is exercised.
 * Table data is wiped by jest.setup.js after each suite.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const { pgPool }   = require('../../src/config/postgres');
const VehicleRepo  = require('../../src/db/repositories/vehicle.repository');
const BookingRepo  = require('../../src/db/repositories/booking.repository');
const TRRepo       = require('../../src/db/repositories/transport_request.repository');
const { ensureCrop } = require('../helpers/crop.helper');

// ─── Seed helpers (insert minimal rows needed for FK constraints) ─────────────

let seededUserId, seededProviderId, seededVehicleId, seededRequestId;

const seedMinimalData = async () => {
  // User
  const { rows: [user] } = await pgPool.query(`
    INSERT INTO users (full_name, email, phone, password_hash, role, status, is_email_verified)
    VALUES ('Tx Farmer', 'txfarmer@test.com', '9100000001', 'hash', 'FARMER', 'ACTIVE', TRUE)
    RETURNING id
  `);
  seededUserId = user.id;

  // Provider user
  const { rows: [provUser] } = await pgPool.query(`
    INSERT INTO users (full_name, email, phone, password_hash, role, status, is_email_verified)
    VALUES ('Tx Provider', 'txprovider@test.com', '9100000002', 'hash', 'LOGISTICS_PROVIDER', 'ACTIVE', TRUE)
    RETURNING id
  `);

  // Provider profile
  const { rows: [prov] } = await pgPool.query(`
    INSERT INTO logistics_providers (user_id, provider_type, company_name, owner_name, contact_email, contact_phone, verification_status, is_active)
    VALUES ($1, 'FLEET_OPERATOR', 'Tx Logistics', 'Tx Owner', 'txprovider@test.com', '9100000002', 'VERIFIED', TRUE)
    RETURNING id
  `, [provUser.id]);
  seededProviderId = prov.id;

  // Vehicle
  const { rows: [v] } = await pgPool.query(`
    INSERT INTO vehicles (provider_id, vehicle_type, make, model_name, year, registration_number, capacity_weight_tons, status)
    VALUES ($1, 'TRUCK', 'Tata', 'LPT', 2022, 'TX${Date.now().toString().slice(-6)}', 10, 'AVAILABLE')
    RETURNING id
  `, [seededProviderId]);
  seededVehicleId = v.id;

  // Transport request — crop_id is NOT NULL: create the crop row first
  const seededCropId = await ensureCrop({
    name: 'Wheat', category: 'GRAIN', perishability: 'LOW',
  });
  const { rows: [tr] } = await pgPool.query(`
    INSERT INTO transport_requests
      (requester_id, crop_id, crop_name, crop_category, perishability_level, quantity_tonnes, unit,
       pickup_address, destination_address, requested_pickup_time, delivery_deadline, status)
    VALUES ($1, $2, 'Wheat', 'GRAIN', 'LOW', 10, 'TONNE',
            '123 Farm', '456 Market',
            NOW() + INTERVAL '1 day', NOW() + INTERVAL '2 days', 'OPEN')
    RETURNING id
  `, [seededUserId, seededCropId]);
  seededRequestId = tr.id;
};

beforeAll(async () => {
  await pgPool.query('SELECT 1'); // ensure connection
  await seedMinimalData();
});

// ─── VehicleRepo.reserveForBooking ───────────────────────────────────────────

describe('VehicleRepo.reserveForBooking', () => {
  afterEach(async () => {
    // Reset vehicle back to AVAILABLE after each test
    await pgPool.query(
      "UPDATE vehicles SET status = 'AVAILABLE' WHERE id = $1",
      [seededVehicleId]
    );
  });

  it('returns a row and flips status to ASSIGNED when vehicle is AVAILABLE', async () => {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await VehicleRepo.reserveForBooking(seededVehicleId, client);
      await client.query('COMMIT');

      expect(result).not.toBeNull();
      expect(result.status).toBe('ASSIGNED');

      const { rows } = await pgPool.query('SELECT status FROM vehicles WHERE id = $1', [seededVehicleId]);
      expect(rows[0].status).toBe('ASSIGNED');
    } finally {
      client.release();
    }
  });

  it('returns null and does NOT change status when vehicle is already ASSIGNED', async () => {
    // Pre-assign the vehicle
    await pgPool.query("UPDATE vehicles SET status = 'ASSIGNED' WHERE id = $1", [seededVehicleId]);

    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await VehicleRepo.reserveForBooking(seededVehicleId, client);
      await client.query('ROLLBACK');

      expect(result).toBeNull();
    } finally {
      client.release();
    }

    // Status should remain ASSIGNED (not changed to AVAILABLE)
    const { rows } = await pgPool.query('SELECT status FROM vehicles WHERE id = $1', [seededVehicleId]);
    expect(rows[0].status).toBe('ASSIGNED');
  });

  it('returns null for a non-existent vehicle ID', async () => {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await VehicleRepo.reserveForBooking('00000000-0000-0000-0000-000000000000', client);
      await client.query('ROLLBACK');
      expect(result).toBeNull();
    } finally {
      client.release();
    }
  });

  it('rolls back reservation correctly when ROLLBACK is issued', async () => {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await VehicleRepo.reserveForBooking(seededVehicleId, client);
      expect(result).not.toBeNull();

      await client.query('ROLLBACK');
    } finally {
      client.release();
    }

    // After rollback the vehicle MUST be AVAILABLE again
    const { rows } = await pgPool.query('SELECT status FROM vehicles WHERE id = $1', [seededVehicleId]);
    expect(rows[0].status).toBe('AVAILABLE');
  });
});

// ─── VehicleRepo.releaseFromBooking ──────────────────────────────────────────

describe('VehicleRepo.releaseFromBooking', () => {
  it('sets vehicle status back to AVAILABLE', async () => {
    await pgPool.query("UPDATE vehicles SET status = 'ASSIGNED' WHERE id = $1", [seededVehicleId]);

    await VehicleRepo.releaseFromBooking(seededVehicleId);

    const { rows } = await pgPool.query('SELECT status FROM vehicles WHERE id = $1', [seededVehicleId]);
    expect(rows[0].status).toBe('AVAILABLE');
  });
});

// ─── BookingRepo.create with optional client ─────────────────────────────────

describe('BookingRepo.create with explicit client', () => {
  it('inserts a booking row when called with a transactional client', async () => {
    // Reserve the vehicle first
    await pgPool.query("UPDATE vehicles SET status = 'ASSIGNED' WHERE id = $1", [seededVehicleId]);

    const client = await pgPool.connect();
    let bookingId;
    try {
      await client.query('BEGIN');

      const booking = await BookingRepo.create(
        {
          requestId:     seededRequestId,
          farmerId:      seededUserId,
          vehicleId:     seededVehicleId,
          providerId:    seededProviderId,
          matchingScore: 0.85,
          scoreBreakdown: { capacity: 1, cost: 0.7 },
          matchingMode:  'MULTIFACTOR',
          estimatedCost: 5000,
          status:        'PENDING',
        },
        client
      );
      bookingId = booking.id || booking._id;

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    // Verify the row was persisted
    const { rows } = await pgPool.query('SELECT id, status FROM bookings WHERE id = $1', [bookingId]);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('PENDING');

    // Cleanup
    await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    await pgPool.query("UPDATE vehicles SET status = 'AVAILABLE' WHERE id = $1", [seededVehicleId]);
    await pgPool.query("UPDATE transport_requests SET status = 'OPEN' WHERE id = $1", [seededRequestId]);
  });

  it('does NOT persist when the transaction is rolled back', async () => {
    await pgPool.query("UPDATE vehicles SET status = 'ASSIGNED' WHERE id = $1", [seededVehicleId]);

    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');

      await BookingRepo.create(
        {
          requestId:     seededRequestId,
          farmerId:      seededUserId,
          vehicleId:     seededVehicleId,
          providerId:    seededProviderId,
          matchingScore: 0.5,
          status:        'PENDING',
        },
        client
      );

      await client.query('ROLLBACK');
    } finally {
      client.release();
    }

    const { rows } = await pgPool.query(
      'SELECT id FROM bookings WHERE request_id = $1',
      [seededRequestId]
    );
    expect(rows).toHaveLength(0);

    // Vehicle stays ASSIGNED because we set it and rolled back — reset for next tests
    await pgPool.query("UPDATE vehicles SET status = 'AVAILABLE' WHERE id = $1", [seededVehicleId]);
  });
});

// ─── TRRepo.updateById with optional client ──────────────────────────────────

describe('TRRepo.updateById with explicit client', () => {
  it('updates the row inside a transaction and persists on COMMIT', async () => {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      await TRRepo.updateById(seededRequestId, { status: 'MATCHED' }, client);
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    const { rows } = await pgPool.query('SELECT status FROM transport_requests WHERE id = $1', [seededRequestId]);
    expect(rows[0].status).toBe('MATCHED');

    // Reset
    await pgPool.query("UPDATE transport_requests SET status = 'OPEN' WHERE id = $1", [seededRequestId]);
  });

  it('update is NOT visible after ROLLBACK', async () => {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      await TRRepo.updateById(seededRequestId, { status: 'BOOKED' }, client);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }

    const { rows } = await pgPool.query('SELECT status FROM transport_requests WHERE id = $1', [seededRequestId]);
    expect(rows[0].status).toBe('OPEN'); // unchanged
  });
});

'use strict';

/**
 * Booking Status-Flow Integration Tests — P0 Stage 1
 *
 * Exercises the provider/farmer booking lifecycle endpoints against real
 * PostgreSQL, verifying the documented behaviour of
 * src/modules/bookings/booking.service.js#updateBookingStatus:
 *
 *   CONFIRMED  — assigned provider only; sets confirmedAt; request stays BOOKED
 *                and the vehicle stays ASSIGNED (no release on confirmation)
 *   REJECTED   — assigned provider only; sets rejectedAt/rejectionReason,
 *                releases the vehicle to AVAILABLE, and reopens the transport
 *                request (status OPEN, booking_id NULL)
 *   CANCELLED  — owning shipper or assigned provider; sets
 *                cancelledAt/cancellationReason and applies the same vehicle
 *                release + request reopen as rejection
 *
 * All three status mutations (vehicle release, request reopen, booking update)
 * run inside one PostgreSQL transaction on a locked booking row, so any
 * mid-flow failure rolls the whole set back together. RBAC negatives,
 * invalid-transition 422s, and a forced mid-flow failure are covered as well.
 */

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app        = require('../../src/app');
const { pgPool } = require('../../src/config/postgres');
const bookingSvc = require('../../src/modules/bookings/booking.service');
const TRRepo     = require('../../src/db/repositories/transport_request.repository');
const {
  createTestUser,
  createTestProvider,
  authHeader,
} = require('../helpers/auth.helper');
const { validVehiclePayload } = require('../helpers/fixtures');
const { ensureCrop } = require('../helpers/crop.helper');

// ─── Shared fixtures ─────────────────────────────────────────────────────────

// Module scope on purpose: the createBookedRequest helper below closes over it.
let cropId;

let provA, provB;
let farmerA, farmerB, driverUser;

/**
 * Provisions a fresh, AVAILABLE vehicle owned by the shared verified provider.
 * Scenarios never share a vehicle: RBAC-negative and invalid-transition cases
 * intentionally end with a PENDING booking whose vehicle stays ASSIGNED, so a
 * shared fixture would make every subsequent scenario's booking creation fail
 * with 409 "Vehicle is no longer available".
 */
const createVehicleForScenario = async () => {
  const res = await request(app)
    .post('/api/v1/vehicles')
    .set('Authorization', authHeader(provA.accessToken))
    .send(validVehiclePayload());
  if (res.status !== 201) {
    throw new Error(`vehicle create failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return res.body.data.vehicle.id || res.body.data.vehicle._id;
};

/**
 * Creates an OPEN transport request as `farmerToken`, provisions a dedicated
 * AVAILABLE vehicle, and books that vehicle on the request. Every caller owns
 * its request/vehicle/booking triple, so scenario ordering and non-mutating
 * (RBAC/transition-failure) predecessors cannot starve later cases.
 */
const createBookedRequest = async (farmerToken) => {
  const reqRes = await request(app)
    .post('/api/v1/transport-requests')
    .set('Authorization', authHeader(farmerToken))
    .send({
      cropId,
      quantityTonnes:     10,
      pickupLocation: { address: 'Status Farm Road', city: 'Pune', state: 'Maharashtra' },
      destination:     { address: 'Status Market Road', city: 'Mumbai', state: 'Maharashtra' },
      requestedPickupTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      deliveryDeadline:    new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    });
  if (reqRes.status !== 201) {
    throw new Error(`request create failed (${reqRes.status}): ${JSON.stringify(reqRes.body)}`);
  }
  const requestId = reqRes.body.data?.transportRequest?.id || reqRes.body.data?.request?.id;
  // Service persists requests as DRAFT; booking requires OPEN or MATCHED.
  await pgPool.query("UPDATE transport_requests SET status = 'OPEN' WHERE id = $1", [requestId]);

  const vehicleId = await createVehicleForScenario();

  const bookingRes = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', authHeader(farmerToken))
    .send({ requestId, vehicleId, matchingMode: 'MANUAL' });
  if (bookingRes.status !== 201) {
    throw new Error(`booking create failed (${bookingRes.status}): ${JSON.stringify(bookingRes.body)}`);
  }

  return {
    requestId,
    vehicleId,
    bookingId: bookingRes.body.data.booking.id || bookingRes.body.data.booking._id,
  };
};

const bookingRow = async (bookingId) => {
  const { rows } = await pgPool.query(
    `SELECT status, confirmed_at, rejected_at, cancelled_at,
            rejection_reason, cancellation_reason, vehicle_id, request_id
       FROM bookings WHERE id = $1`,
    [bookingId]
  );
  return rows[0];
};

const requestRow = async (requestId) => {
  const { rows } = await pgPool.query(
    'SELECT status, booking_id FROM transport_requests WHERE id = $1',
    [requestId]
  );
  return rows[0];
};

const vehicleStatus = async (scenarioVehicleId) => {
  const { rows } = await pgPool.query('SELECT status FROM vehicles WHERE id = $1', [scenarioVehicleId]);
  return rows[0].status;
};

// ─── Suite ────────────────────────────────────────────────────────────────────

describe('Booking status flow (confirm / reject / cancel)', () => {
  beforeAll(async () => {
    cropId = await ensureCrop({ name: 'Wheat', category: 'GRAIN', perishability: 'LOW' });

    provA = await createTestProvider(app, { verified: true });
    provB = await createTestProvider(app, { verified: true });

    farmerA   = await createTestUser(app, { fullName: 'Status Farmer A' });
    farmerB   = await createTestUser(app, { fullName: 'Status Farmer B' });
    driverUser = await createTestUser(app, { role: 'DRIVER', fullName: 'Status Driver' });

    // Vehicles are provisioned per scenario (createVehicleForScenario) so that
    // non-mutating RBAC/transition cases cannot leave a shared vehicle
    // ASSIGNED and starve subsequent booking creations with 409.
  });

  // ── 1. Provider confirms a valid booking ───────────────────────────────────

  describe('POST /api/v1/bookings/:id/confirm', () => {
    it('assigned provider confirms a PENDING booking and timestamps it', async () => {
      const { bookingId, requestId, vehicleId } = await createBookedRequest(farmerA.accessToken);

      const res = await request(app)
        .post(`/api/v1/bookings/${bookingId}/confirm`)
        .set('Authorization', authHeader(provA.accessToken));
      expect(res.status).toBe(200);
      expect(res.body.data.booking.status).toBe('CONFIRMED');

      const row = await bookingRow(bookingId);
      expect(row.status).toBe('CONFIRMED');
      expect(row.confirmed_at).not.toBeNull();

      // Defined behaviour: confirmation allocates — request stays BOOKED,
      // vehicle stays ASSIGNED, and no reopen/release occurs.
      expect((await requestRow(requestId)).status).toBe('BOOKED');
      expect(await vehicleStatus(vehicleId)).toBe('ASSIGNED');

      // Return this scenario's vehicle to the pool for hygiene only; later
      // scenarios provision their own vehicles regardless of this cleanup.
      await pgPool.query("UPDATE vehicles SET status = 'AVAILABLE' WHERE id = $1", [vehicleId]);
      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
      await pgPool.query(
        "UPDATE transport_requests SET status = 'OPEN', booking_id = NULL WHERE id = $1",
        [requestId]
      );
    });
  });

  // ── 2-3. Provider rejects: booking rejected, vehicle released, request reopened ──

  describe('POST /api/v1/bookings/:id/reject', () => {
    it('stores the reason, releases the vehicle, and reopens the request', async () => {
      const { bookingId, requestId, vehicleId } = await createBookedRequest(farmerA.accessToken);

      const res = await request(app)
        .post(`/api/v1/bookings/${bookingId}/reject`)
        .set('Authorization', authHeader(provA.accessToken))
        .send({ reason: 'Vehicle pulled for maintenance' });
      expect(res.status).toBe(200);
      expect(res.body.data.booking.status).toBe('REJECTED');

      const row = await bookingRow(bookingId);
      expect(row.status).toBe('REJECTED');
      expect(row.rejected_at).not.toBeNull();
      expect(row.rejection_reason).toBe('Vehicle pulled for maintenance');

      // Business rule defined in the service: rejection releases the vehicle …
      expect(await vehicleStatus(vehicleId)).toBe('AVAILABLE');
      // … and reopens the transport request with its booking link cleared.
      const reqRow = await requestRow(requestId);
      expect(reqRow.status).toBe('OPEN');
      expect(reqRow.booking_id).toBeNull();

      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    });
  });

  // ── 4-5. Farmer cancels own booking: release + consistent request update ────

  describe('POST /api/v1/bookings/:id/cancel (shipper)', () => {
    it('owning farmer cancels; vehicle released and request reopened consistently', async () => {
      const { bookingId, requestId, vehicleId } = await createBookedRequest(farmerA.accessToken);

      const res = await request(app)
        .post(`/api/v1/bookings/${bookingId}/cancel`)
        .set('Authorization', authHeader(farmerA.accessToken))
        .send({ reason: 'Crop sold elsewhere' });
      expect(res.status).toBe(200);
      expect(res.body.data.booking.status).toBe('CANCELLED');

      const row = await bookingRow(bookingId);
      expect(row.status).toBe('CANCELLED');
      expect(row.cancelled_at).not.toBeNull();
      expect(row.cancellation_reason).toBe('Crop sold elsewhere');

      expect(await vehicleStatus(vehicleId)).toBe('AVAILABLE');
      const reqRow = await requestRow(requestId);
      expect(reqRow.status).toBe('OPEN');
      expect(reqRow.booking_id).toBeNull();

      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    });

    it('assigned provider may also cancel the booking', async () => {
      const { bookingId, requestId, vehicleId } = await createBookedRequest(farmerA.accessToken);

      const res = await request(app)
        .post(`/api/v1/bookings/${bookingId}/cancel`)
        .set('Authorization', authHeader(provA.accessToken))
        .send({ reason: 'Provider-initiated cancellation' });
      expect(res.status).toBe(200);
      expect((await bookingRow(bookingId)).status).toBe('CANCELLED');
      expect(await vehicleStatus(vehicleId)).toBe('AVAILABLE');
      expect((await requestRow(requestId)).status).toBe('OPEN');

      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    });
  });

  // ── 6. Unauthorized stakeholders cannot change another party's booking ────

  describe('RBAC denials', () => {
    it('a farmer cannot confirm a booking (provider-only route)', async () => {
      const { bookingId } = await createBookedRequest(farmerA.accessToken);
      const res = await request(app)
        .post(`/api/v1/bookings/${bookingId}/confirm`)
        .set('Authorization', authHeader(farmerA.accessToken));
      expect(res.status).toBe(403);
      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    });

    it('a different provider cannot reject the assigned provider\'s booking', async () => {
      const { bookingId, vehicleId } = await createBookedRequest(farmerA.accessToken);
      const res = await request(app)
        .post(`/api/v1/bookings/${bookingId}/reject`)
        .set('Authorization', authHeader(provB.accessToken))
        .send({ reason: 'hostile takeover attempt' });
      expect(res.status).toBe(403);
      // Nothing changed for the booking, request link, or vehicle.
      expect((await bookingRow(bookingId)).status).toBe('PENDING');
      expect(await vehicleStatus(vehicleId)).toBe('ASSIGNED');
      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    });

    it('another farmer cannot cancel a booking they do not own', async () => {
      const { bookingId } = await createBookedRequest(farmerA.accessToken);
      const res = await request(app)
        .post(`/api/v1/bookings/${bookingId}/cancel`)
        .set('Authorization', authHeader(farmerB.accessToken))
        .send({ reason: 'not mine' });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/cancel your own/i);
      expect((await bookingRow(bookingId)).status).toBe('PENDING');
      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    });

    it('a driver (neither shipper nor assigned provider) cannot cancel', async () => {
      const { bookingId } = await createBookedRequest(farmerA.accessToken);
      const res = await request(app)
        .post(`/api/v1/bookings/${bookingId}/cancel`)
        .set('Authorization', authHeader(driverUser.accessToken))
        .send({ reason: 'driver attempt' });
      expect(res.status).toBe(403);
      expect((await bookingRow(bookingId)).status).toBe('PENDING');
      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    });
  });

  // ── 7. Invalid transitions ──────────────────────────────────────────────────

  describe('invalid status transitions', () => {
    it('rejects confirm and reject on an already-CANCELLED booking with 422', async () => {
      const { bookingId } = await createBookedRequest(farmerA.accessToken);

      const cancelRes = await request(app)
        .post(`/api/v1/bookings/${bookingId}/cancel`)
        .set('Authorization', authHeader(farmerA.accessToken))
        .send({ reason: 'first, valid cancellation' });
      expect(cancelRes.status).toBe(200);

      for (const action of ['confirm', 'reject']) {
        const res = await request(app)
          .post(`/api/v1/bookings/${bookingId}/${action}`)
          .set('Authorization', authHeader(provA.accessToken))
          .send(action === 'reject' ? { reason: 'late' } : {});
        expect(res.status).toBe(422);
        expect(res.body.message).toMatch(/cannot transition from CANCELLED/i);
      }

      expect((await bookingRow(bookingId)).status).toBe('CANCELLED');
      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    });

    it('rejects a second reject on an already-REJECTED booking with 422', async () => {
      const { bookingId } = await createBookedRequest(farmerA.accessToken);

      const first = await request(app)
        .post(`/api/v1/bookings/${bookingId}/reject`)
        .set('Authorization', authHeader(provA.accessToken))
        .send({ reason: 'first rejection' });
      expect(first.status).toBe(200);

      const second = await request(app)
        .post(`/api/v1/bookings/${bookingId}/reject`)
        .set('Authorization', authHeader(provA.accessToken))
        .send({ reason: 'double rejection' });
      expect(second.status).toBe(422);
      expect(second.body.message).toMatch(/cannot transition from REJECTED/i);

      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    });
  });

  // ── 8. Forced mid-flow failure ──────────────────────────────────────────────
  //
  // Transactional rollback guarantee: updateBookingStatus wraps vehicle
  // release, request reopen and the booking update in one PostgreSQL
  // transaction. Injecting a failure at the request-update step must leave
  // ALL THREE records exactly as they were — including the vehicle, which
  // must remain ASSIGNED because its release is rolled back with the rest.
  describe('forced mid-flow failure', () => {
    it('booking, request, and vehicle all stay unchanged after rollback', async () => {
      const { bookingId, requestId, vehicleId } = await createBookedRequest(farmerA.accessToken);

      const spy = jest
        .spyOn(TRRepo, 'updateById')
        .mockRejectedValueOnce(new Error('injected request-update failure'));

      try {
        await expect(
          bookingSvc.updateBookingStatus(bookingId, 'REJECTED', {
            reason: 'trigger failure path',
            actorId: provA.user.id,
            actorRole: 'LOGISTICS_PROVIDER',
            io: null,
          })
        ).rejects.toThrow('injected request-update failure');
      } finally {
        spy.mockRestore();
      }

      // Authoritative records untouched by the failed attempt …
      expect((await bookingRow(bookingId)).status).toBe('PENDING');
      const reqRow = await requestRow(requestId);
      expect(reqRow.status).toBe('BOOKED');
      expect(reqRow.booking_id).not.toBeNull();

      // … and the transactional rollback restores full consistency: the
      // vehicle's in-transaction release is undone, so it stays ASSIGNED
      // to the still-PENDING booking.
      expect(await vehicleStatus(vehicleId)).toBe('ASSIGNED');

      await pgPool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
      await pgPool.query(
        "UPDATE transport_requests SET status = 'OPEN', booking_id = NULL WHERE id = $1",
        [requestId]
      );
      await pgPool.query("UPDATE vehicles SET status = 'AVAILABLE' WHERE id = $1", [vehicleId]);
    });
  });
});

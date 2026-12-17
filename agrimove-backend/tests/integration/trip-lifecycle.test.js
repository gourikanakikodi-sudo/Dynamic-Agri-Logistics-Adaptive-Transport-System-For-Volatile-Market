'use strict';

/**
 * Trip Lifecycle Integration Tests
 *
 * Verifies the implemented behaviour of src/modules/trips/*:
 *   - creation from a CONFIRMED booking (driver assignment, occupancy,
 *     vehicle IN_SERVICE, booking.trip_id link, request IN_TRANSIT, audit row)
 *   - creation guards: non-CONFIRMED booking 422, duplicate trip 409,
 *     wrong provider 403, unknown booking 404
 *   - status transitions: happy ACCEPTED → IN_PROGRESS → DELIVERED chain and
 *     the documented release semantics (vehicle AVAILABLE, driver AVAILABLE,
 *     driver total_trips increment, booking COMPLETED, request DELIVERED)
 *   - CANCELLED releases vehicle and driver only (booking/request untouched —
 *     pinned as implemented)
 *   - invalid transition 422, unauthorized farmer 403, unknown trip 404
 *   - confirm-delivery: owner happy path + duplicate 409 + non-owner 403 +
 *     pre-DELIVERED 422
 */

const request  = require('supertest');
const path     = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const app      = require('../../src/app');
const { pgPool } = require('../../src/config/postgres');
const { authHeader } = require('../helpers/auth.helper');
const { buildFlowChain } = require('../helpers/business-flow.helper');

const tripRow = async (tripId) => {
  const { rows } = await pgPool.query(
    `SELECT status, accepted_at, started_at, delivered_at, cancelled_at,
            cancellation_reason, vehicle_id, driver_id, booking_id, request_id
       FROM trips WHERE id = $1`,
    [tripId]
  );
  return rows[0];
};

const vehicleStatus = async (vehicleId) => {
  const { rows } = await pgPool.query('SELECT status FROM vehicles WHERE id = $1', [vehicleId]);
  return rows[0]?.status;
};

const driverRow = async (driverId) => {
  const { rows } = await pgPool.query(
    'SELECT availability, current_shipment_id, total_trips FROM drivers WHERE id = $1',
    [driverId]
  );
  return rows[0];
};

const auditExists = async (eventType, tripId) => {
  const { rows } = await pgPool.query(
    'SELECT 1 FROM audit_logs WHERE event_type = $1 AND target_id = $2::uuid LIMIT 1',
    [eventType, tripId]
  );
  return rows.length > 0;
};

describe('Trip lifecycle', () => {
  describe('POST /api/v1/trips/from-booking/:bookingId', () => {
    it('creates an ASSIGNED trip with driver occupancy and downstream links', async () => {
      const chain = await buildFlowChain(app, { withTrip: true, tripDriver: true });

      const trip = await tripRow(chain.tripId);
      expect(trip.status).toBe('ASSIGNED');
      expect(String(trip.booking_id)).toBe(String(chain.bookingId));
      expect(String(trip.request_id)).toBe(String(chain.requestId));
      expect(String(trip.vehicle_id)).toBe(String(chain.vehicleId));
      expect(String(trip.driver_id)).toBe(String(chain.driverId));

      // Vehicle enters service; driver is occupied and pinned to the request.
      expect(await vehicleStatus(chain.vehicleId)).toBe('IN_SERVICE');
      const driver = await driverRow(chain.driverId);
      expect(driver.availability).toBe('ON_TRIP');
      expect(String(driver.current_shipment_id)).toBe(String(chain.requestId));

      // Booking links its trip; request moves to IN_TRANSIT.
      const { rows: [booking] } = await pgPool.query(
        'SELECT trip_id, status FROM bookings WHERE id = $1',
        [chain.bookingId]
      );
      expect(String(booking.trip_id)).toBe(String(chain.tripId));
      expect(booking.status).toBe('CONFIRMED');

      const { rows: [reqRow] } = await pgPool.query(
        'SELECT status FROM transport_requests WHERE id = $1',
        [chain.requestId]
      );
      expect(reqRow.status).toBe('IN_TRANSIT');

      expect(await auditExists('TRIP_CREATED', chain.tripId)).toBe(true);
    });

    it('rejects creation for a booking that is not CONFIRMED (422)', async () => {
      const chain = await buildFlowChain(app);
      // Leave the freshly created booking PENDING: confirm never happened.
      await pgPool.query("UPDATE bookings SET status = 'PENDING', confirmed_at = NULL WHERE id = $1", [chain.bookingId]);
      await pgPool.query("UPDATE vehicles SET status = 'AVAILABLE' WHERE id = $1", [chain.vehicleId]);

      const res = await request(app)
        .post(`/api/v1/trips/from-booking/${chain.bookingId}`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({});
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/CONFIRMED bookings/i);
    });

    it('rejects a duplicate trip for the same booking (409)', async () => {
      const chain = await buildFlowChain(app, { withTrip: true });
      const res = await request(app)
        .post(`/api/v1/trips/from-booking/${chain.bookingId}`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({});
      expect(res.status).toBe(409);
    });

    it('rejects creation by a provider who does not own the booking (403)', async () => {
      const chain = await buildFlowChain(app);
      const outsider = await require('../helpers/auth.helper').createTestProvider(app, { verified: true });
      const res = await request(app)
        .post(`/api/v1/trips/from-booking/${chain.bookingId}`)
        .set('Authorization', authHeader(outsider.accessToken))
        .send({});
      expect(res.status).toBe(403);
    });

    it('returns 404 for an unknown booking id', async () => {
      const chain = await buildFlowChain(app);
      const res = await request(app)
        .post('/api/v1/trips/from-booking/00000000-0000-0000-0000-00000000dead')
        .set('Authorization', authHeader(chain.providerToken))
        .send({});
      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /api/v1/trips/:id/status', () => {
    it('walks ACCEPTED → IN_PROGRESS → DELIVERED and releases everything', async () => {
      const chain = await buildFlowChain(app, { withTrip: true, tripDriver: true });
      const tripsBefore = (await driverRow(chain.driverId)).total_trips;

      const accepted = await request(app)
        .patch(`/api/v1/trips/${chain.tripId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'ACCEPTED' });
      expect(accepted.status).toBe(200);

      const inProgress = await request(app)
        .patch(`/api/v1/trips/${chain.tripId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'IN_PROGRESS' });
      expect(inProgress.status).toBe(200);

      const delivered = await request(app)
        .patch(`/api/v1/trips/${chain.tripId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'DELIVERED', notes: 'Delivered at mandi gate' });
      expect(delivered.status).toBe(200);

      const trip = await tripRow(chain.tripId);
      expect(trip.status).toBe('DELIVERED');
      expect(trip.accepted_at).not.toBeNull();
      expect(trip.started_at).not.toBeNull();
      expect(trip.delivered_at).not.toBeNull();

      // Documented release semantics on DELIVERED.
      expect(await vehicleStatus(chain.vehicleId)).toBe('AVAILABLE');
      const driver = await driverRow(chain.driverId);
      expect(driver.availability).toBe('AVAILABLE');
      expect(driver.current_shipment_id).toBeNull();
      expect(driver.total_trips).toBe(tripsBefore + 1);

      const { rows: [booking] } = await pgPool.query(
        'SELECT status, completed_at FROM bookings WHERE id = $1',
        [chain.bookingId]
      );
      expect(booking.status).toBe('COMPLETED');
      expect(booking.completed_at).not.toBeNull();

      const { rows: [reqRow] } = await pgPool.query(
        'SELECT status FROM transport_requests WHERE id = $1',
        [chain.requestId]
      );
      expect(reqRow.status).toBe('DELIVERED');
    });

    it('CANCELLED releases vehicle and driver but leaves booking/request unchanged (pinned implementation)', async () => {
      const chain = await buildFlowChain(app, { withTrip: true, tripDriver: true });

      const res = await request(app)
        .patch(`/api/v1/trips/${chain.tripId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'CANCELLED', notes: 'Cargo withdrawn' });
      expect(res.status).toBe(200);

      const trip = await tripRow(chain.tripId);
      expect(trip.status).toBe('CANCELLED');
      expect(trip.cancelled_at).not.toBeNull();
      expect(trip.cancellation_reason).toBe('Cargo withdrawn');

      expect(await vehicleStatus(chain.vehicleId)).toBe('AVAILABLE');
      const driver = await driverRow(chain.driverId);
      expect(driver.availability).toBe('AVAILABLE');
      expect(driver.current_shipment_id).toBeNull();

      // Implemented behaviour: cancellation releases vehicle/driver only.
      const { rows: [booking] } = await pgPool.query(
        'SELECT status FROM bookings WHERE id = $1',
        [chain.bookingId]
      );
      expect(booking.status).toBe('CONFIRMED');
      const { rows: [reqRow] } = await pgPool.query(
        'SELECT status FROM transport_requests WHERE id = $1',
        [chain.requestId]
      );
      expect(reqRow.status).toBe('IN_TRANSIT');
    });

    it('rejects an invalid transition with 422', async () => {
      const chain = await buildFlowChain(app, { withTrip: true });
      const res = await request(app)
        .patch(`/api/v1/trips/${chain.tripId}/status`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'DELIVERED' });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/cannot transition from ASSIGNED/i);
    });

    it('rejects a farmer (non-stakeholder actor) with 403', async () => {
      const chain = await buildFlowChain(app, { withTrip: true });
      const res = await request(app)
        .patch(`/api/v1/trips/${chain.tripId}/status`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({ status: 'ACCEPTED' });
      expect(res.status).toBe(403);
    });

    it('returns 404 for an unknown trip id', async () => {
      const chain = await buildFlowChain(app);
      const res = await request(app)
        .patch('/api/v1/trips/00000000-0000-0000-0000-00000000dead/status')
        .set('Authorization', authHeader(chain.providerToken))
        .send({ status: 'ACCEPTED' });
      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/v1/trips/:id/confirm-delivery', () => {
    it('owner confirms a DELIVERED trip exactly once', async () => {
      const chain = await buildFlowChain(app, { withTrip: true, tripDriver: true });

      for (const status of ['ACCEPTED', 'IN_PROGRESS', 'DELIVERED']) {
        const step = await request(app)
          .patch(`/api/v1/trips/${chain.tripId}/status`)
          .set('Authorization', authHeader(chain.providerToken))
          .send({ status });
        expect(step.status).toBe(200);
      }

      const confirm = await request(app)
        .post(`/api/v1/trips/${chain.tripId}/confirm-delivery`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({ notes: 'Received in good condition', proofUrl: 'https://example.com/pod.jpg' });
      expect(confirm.status).toBe(200);
      expect(confirm.body.data.trip.deliveryConfirmation.isConfirmed).toBe(true);

      const trip = await tripRow(chain.tripId);
      void trip;

      const duplicate = await request(app)
        .post(`/api/v1/trips/${chain.tripId}/confirm-delivery`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({});
      expect(duplicate.status).toBe(409);

      const providerAttempt = await request(app)
        .post(`/api/v1/trips/${chain.tripId}/confirm-delivery`)
        .set('Authorization', authHeader(chain.providerToken))
        .send({});
      expect(providerAttempt.status).toBe(403);
    });

    it('rejects confirmation before the trip is DELIVERED (422)', async () => {
      const chain = await buildFlowChain(app, { withTrip: true });
      const res = await request(app)
        .post(`/api/v1/trips/${chain.tripId}/confirm-delivery`)
        .set('Authorization', authHeader(chain.farmerToken))
        .send({});
      expect(res.status).toBe(422);
    });
  });

  describe('GET /api/v1/trips', () => {
    it('scopes the farmer list to their own trips', async () => {
      const chain = await buildFlowChain(app, { withTrip: true });
      const res = await request(app)
        .get('/api/v1/trips')
        .set('Authorization', authHeader(chain.farmerToken));
      expect(res.status).toBe(200);
      const ids = res.body.data.data.map((t) => String(t.id || t._id));
      expect(ids).toContain(String(chain.tripId));
      for (const t of res.body.data.data) {
        expect(String(t.farmerId)).toBe(String(chain.farmerId));
      }
    });
  });
});

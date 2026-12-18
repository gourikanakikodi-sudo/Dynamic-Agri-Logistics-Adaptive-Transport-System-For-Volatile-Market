'use strict';

// Exercise the local demo without retaining test assignments or sending notifications.
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const assert = require('node:assert/strict');
const { pgPool } = require('../src/config/postgres');
const operations = require('../src/modules/bookings/agentOperations');
require('../src/modules/notifications/notification.service').sendPushNotification = async () => {};
const bookings = require('../src/modules/bookings/booking.service');
const trips = require('../src/modules/trips/trip.service');

async function verify(db) {
  const {
    rows: [target],
  } = await db.query('SELECT current_database() AS db,host(inet_server_addr()) AS host');
  assert.equal(target.db, 'agrimove');
  assert.ok(['::1', '127.0.0.1'].includes(target.host) && process.env.NODE_ENV !== 'production');
  await db.query('BEGIN');
  const query = pgPool.query;
  try {
    // Keep repository calls on this one rollback-only connection.
    pgPool.query = db.query.bind(db);
    const {
      rows: [agent],
    } = await db.query("SELECT id AS _id,role FROM users WHERE email='agent@agrimove.example'");
    const read = async () => operations.dashboard(db, agent);
    const result = await read();
    const run = result.bookings.filter((b) => b.run === 'Karnataka demo');
    assert.equal(run.length, 7);
    assert.equal(result.vehicles.length, 6);
    assert.equal(new Set(result.vehicles.map((v) => v.driverId)).size, 6);
    assert.equal(run.filter((b) => b.status === 'IN_TRANSIT').length, 3);
    assert.equal(run.filter((b) => b.status === 'DELIVERED').length, 3);
    assert.equal(run.filter((b) => b.invoice).length, 6);
    assert.equal(
      run.filter((b) => b.status === 'DELIVERED').reduce((sum, b) => sum + b.estimatedCost, 0),
      14500
    );
    const assigned = run.find((b) => b.status === 'ASSIGNED');
    if (assigned) {
      const tripId = assigned.tripId;
      const op = (data) => operations.operate(db, agent, assigned.id, { tripId, ...data });
      await assert.rejects(op({ action: 'dispatch' }), { statusCode: 409 });
      await op({ action: 'delay', minutes: 30, notes: 'Test delay' });
      await op({ action: 'breakdown', notes: 'Test breakdown' });
      const option = assigned.options[0];
      assert.ok(option, 'No available replacement in current fleet');
      await op({ action: 'reassign', vehicleId: option.id, driverId: option.driverId });
      const moved = (await read()).bookings.find((x) => x.id === assigned.id);
      assert.equal(moved.driverId, option.driverId);
      assert.equal(moved.history.length, assigned.history.length + 3);
      console.log(
        'PASS - counts, existing assignment, duplicate guard, incidents and reassignment'
      );
      return;
    }
    const b = run.find((b) => !b.tripId);
    assert.ok(b, 'Expected one undispatched demo load');
    // Simulate a fresh request only in this uncommitted test transaction.
    await db.query("UPDATE bookings SET status='PENDING',confirmed_at=NULL WHERE id=$1", [b.id]);
    const op = (data) => operations.operate(db, agent, b.id, data);
    const assignment = (v) => ({ vehicleId: v.id, driverId: v.driverId });
    const dispatch = { action: 'dispatch', ...assignment(b.options[0]) };
    await assert.rejects(op(dispatch), { statusCode: 409 });
    const {
      rows: [foreign],
    } = await db.query("SELECT id AS _id,role FROM users WHERE email='agent.kolar@example.com'");
    assert.ok(foreign);
    await assert.rejects(operations.operate(db, foreign, b.id, dispatch), { statusCode: 404 });
    await assert.rejects(operations.dashboard(db, { ...agent, role: 'FARMER' }), {
      statusCode: 403,
    });
    await bookings.updateBookingStatus(b.id, 'CONFIRMED', {
      actorId: agent._id,
      actorRole: agent.role,
    });
    assert.equal((await read()).bookings.find((x) => x.id === b.id).status, 'CONFIRMED');
    await assert.rejects(op({ ...dispatch, driverId: b.options[1].driverId }), { statusCode: 409 });
    assert.equal(operations.recommend({ ...b, totalWeightKg: 20000 }, result.vehicles).length, 0);
    const tripId = await op(dispatch);
    await assert.rejects(op(dispatch), { statusCode: 409 });
    await trips.updateTripStatus(tripId, 'ACCEPTED', agent);
    await trips.updateTripStatus(tripId, 'IN_PROGRESS', agent);
    await op({ action: 'delay', minutes: 40, notes: 'Traffic', tripId });
    await op({ action: 'breakdown', notes: 'Tyre damage', tripId });
    const replacement = (await read()).bookings.find((x) => x.id === b.id).options[0];
    await op({ action: 'reassign', tripId, ...assignment(replacement) });
    const after = await read();
    const moved = after.bookings.find((x) => x.id === b.id);
    assert.equal(moved.driverId, replacement.driverId);
    assert.equal(moved.history.length, 4);
    assert.equal(after.vehicles.find((v) => v.id === dispatch.vehicleId).status, 'MAINTENANCE');
    await trips.updateTripStatus(tripId, 'DELIVERED', agent);
    assert.equal((await read()).bookings.find((x) => x.id === b.id).status, 'DELIVERED');
    console.log(
      'PASS - demo counts, access, confirmation, capacity, dispatch, duplicate guard, incidents, reassignment, delivery'
    );
  } finally {
    pgPool.query = query;
    await db.query('ROLLBACK');
  }
}
pgPool
  .connect()
  .then(async (db) => {
    try {
      await verify(db);
    } finally {
      db.release();
    }
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pgPool.end());

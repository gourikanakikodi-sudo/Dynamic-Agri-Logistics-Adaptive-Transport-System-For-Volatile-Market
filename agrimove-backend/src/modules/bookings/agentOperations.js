'use strict';

const { pgPool } = require('../../config/postgres');
const ApiError = require('../../utils/ApiError');
const asyncHandler = require('../../utils/asyncHandler');
const { capacityScore } = require('../matching/scoring/capacityScore');
const { distanceScore, haversineKm } = require('../matching/scoring/distanceScore');
const { perishabilityScore } = require('../matching/scoring/perishabilityScore');
const { WEIGHTS_BY_PERISHABILITY, DEFAULT_SPEED_KMH } = require('../matching/matching.config');
const { calculateFare } = require('../../services/pricingService');
const { z } = require('zod');
const { sendPushNotification } = require('../notifications/notification.service');

async function notifyDriverAssignment(tripId) {
  const { rows: [assignment] } = await pgPool.query(
    `SELECT t.id AS "tripId",t.booking_id AS "bookingId",t.request_id AS "requestId",
       t.status,u.id AS "driverUserId"
     FROM trips t JOIN drivers d ON d.id=t.driver_id JOIN users u ON u.id=d.user_id
     WHERE t.id=$1`, [tripId]
  );
  if (!assignment) return;
  const payload = {
    tripId: assignment.tripId,
    bookingId: assignment.bookingId,
    requestId: assignment.requestId,
    status: assignment.status,
    assignedAt: new Date().toISOString(),
  };
  try {
    const io = require('../../config/socket').getIO();
    io?.to(`user:${assignment.driverUserId}`).emit('trip:assigned', payload);
  } catch (_) {
    // Assignment is committed; delivery notifications are best effort.
  }
  sendPushNotification(assignment.driverUserId, {
    title: 'New Trip Assigned',
    body: 'You have been assigned a new delivery trip.',
    data: { type: 'trip:assigned', ...payload },
  }).catch(() => {});
}

async function provider(db, actor, lock = false) {
  const {
    rows: [p],
  } = await db.query(
    `SELECT id FROM logistics_providers WHERE user_id=$1
    AND verification_status='VERIFIED' AND is_active AND NOT is_deleted ${lock ? 'FOR UPDATE' : ''}`,
    [actor._id]
  );
  if (actor.role !== 'AGENT' || !p) throw new ApiError(403, 'Verified agent fleet required.');
  return p.id;
}

const live = "('ASSIGNED','ACCEPTED','IN_PROGRESS')";
async function fleet(db, id) {
  const { rows } = await db.query(
    `SELECT v.id,v.registration_number AS "licensePlate",v.vehicle_type AS "vehicleType",
    v.make,v.model_name AS model,v.status,(v.capacity_weight_tons*1000)::float AS "capacityKg",
    d.id AS "driverId",u.full_name AS "driverName",u.phone,d.availability,
    d.current_location_lat AS lat,d.current_location_lng AS lng,
    (d.is_active AND d.verification_status='VERIFIED' AND d.license_expiry>=CURRENT_DATE AND u.status='ACTIVE'
       AND NOT u.is_deleted AND d.availability='AVAILABLE' AND d.current_shipment_id IS NULL
       AND NOT EXISTS(SELECT 1 FROM trips t WHERE t.driver_id=d.id AND t.status IN ${live})) AS ready,
    NOT EXISTS(SELECT 1 FROM trips t WHERE t.vehicle_id=v.id AND t.status IN ${live}) AS idle,
    ARRAY(SELECT id FROM bookings b WHERE b.vehicle_id=v.id AND b.status IN ('PENDING','CONFIRMED')) AS reservations
    FROM vehicles v LEFT JOIN drivers d ON d.id=v.assigned_driver_id AND d.provider_id=v.provider_id
      AND d.assigned_vehicle_id=v.id AND NOT d.is_deleted
    LEFT JOIN users u ON u.id=d.user_id WHERE v.provider_id=$1 AND NOT v.is_deleted ORDER BY v.registration_number`,
    [id]
  );
  return rows;
}
function recommend(b, vehicles) {
  const candidates = vehicles
    .filter(
      (v) =>
        v.ready &&
        v.idle &&
        v.reservations.every((id) => id === b.id) &&
        (v.status === 'AVAILABLE' || (v.status === 'ASSIGNED' && v.id === b.vehicleId)) &&
        v.capacityKg >= b.totalWeightKg &&
        (!b.cold || v.vehicleType === 'REFRIGERATED_TRUCK')
    )
    .map((v) => ({
      ...v,
      km: [v.lat, v.lng, b.lat, b.lng].some((x) => x == null)
        ? null
        : Math.round(haversineKm(+v.lat, +v.lng, +b.lat, +b.lng)),
    }));
  const distances = candidates.map((v) => v.km).filter((k) => k != null);
  const w = WEIGHTS_BY_PERISHABILITY[b.level] || WEIGHTS_BY_PERISHABILITY.MEDIUM;
  for (const v of candidates) {
    const proximity =
      v.km == null ? 0 : distanceScore(v.km, Math.min(...distances), Math.max(...distances));
    v.score = Math.round(
      (w.capacity * capacityScore(v.capacityKg, b.totalWeightKg) +
        w.distance * proximity +
        w.perishability * perishabilityScore(v.vehicleType, b.level, b.cold)) /
        (w.capacity + w.distance + w.perishability)
    );
    if ([b.lat, b.lng, b.destLat, b.destLng].every((x) => x != null)) {
      const km = Math.max(
        1,
        Math.round(haversineKm(+b.lat, +b.lng, +b.destLat, +b.destLng) * 1.25)
      );
      v.estimate = calculateFare(km, v.vehicleType, b.totalWeightKg / 1000).totalFare;
    }
  }
  return candidates.sort((a, b) => b.score - a.score);
}
const fields = `b.id,b.vehicle_id AS "vehicleId",b.request_id AS "requestId",b.farmer_id AS "requesterId",
  (r.quantity_tonnes*1000)::float AS "totalWeightKg",r.perishability_level AS level,c.requires_refrigeration AS cold,
  r.pickup_lat AS lat,r.pickup_lng AS lng,r.destination_lat AS "destLat",r.destination_lng AS "destLng"`;
const source = `FROM bookings b JOIN transport_requests r ON r.id=b.request_id AND r.requester_id=b.farmer_id
  JOIN crops c ON c.id=r.crop_id`;
async function dashboard(db, actor) {
  const id = await provider(db, actor);
  const [vehicles, availableDriverResult] = await Promise.all([
    fleet(db, id),
    db.query(
      `SELECT COUNT(*)::int AS count
       FROM drivers d JOIN users u ON u.id=d.user_id
       WHERE d.provider_id=$1 AND NOT d.is_deleted AND d.is_active
         AND d.verification_status='VERIFIED' AND d.license_expiry>=CURRENT_DATE
         AND d.availability='AVAILABLE' AND d.current_shipment_id IS NULL
         AND u.status='ACTIVE' AND NOT u.is_deleted
         AND NOT EXISTS (SELECT 1 FROM trips t
           WHERE t.driver_id=d.id AND t.status IN ${live})`,
      [id]
    ),
  ]);
  const { rows: bookings } = await db.query(
    `SELECT ${fields},f.full_name AS "requesterName",r.crop_name AS "cropName",
    r.pickup_address AS origin,r.destination_address AS destination,r.delivery_deadline AS "targetDeliveryDate",
    r.preferred_vehicle_type AS "vehicleTypeRequired",b.pricing_breakdown->>'run' AS run,
    COALESCE(b.agreed_cost,b.estimated_cost,0)::float AS "estimatedCost",b.base_price::float AS base,
    b.dynamic_multiplier::float AS multiplier,v.registration_number AS "vehiclePlate",
    t.id AS "tripId",t.workflow_stage AS stage,t.driver_id AS "driverId",du.full_name AS "driverName",
    CASE WHEN t.status='IN_PROGRESS' THEN 'IN_TRANSIT' WHEN t.status IN ('ASSIGNED','ACCEPTED') THEN 'ASSIGNED'
      WHEN t.status='DELIVERED' THEN 'DELIVERED' ELSE b.status::text END AS status,
    i.invoice_number AS invoice,i.status AS payment,i.total_amount::float AS amount,i.due_date AS due,
    COALESCE((SELECT json_agg(json_build_object('type',e.event_type,'place',e.location_address,
      'notes',e.notes,'at',e.occurred_at,'lat',e.location_lat,'lng',e.location_lng) ORDER BY e.occurred_at DESC)
      FROM tracking_events e WHERE e.trip_id=t.id),'[]') AS history
    ${source} JOIN users f ON f.id=b.farmer_id LEFT JOIN vehicles v ON v.id=b.vehicle_id
    LEFT JOIN trips t ON t.id=b.trip_id AND t.provider_id=b.provider_id AND t.booking_id=b.id
    LEFT JOIN drivers d ON d.id=t.driver_id LEFT JOIN users du ON du.id=d.user_id
    LEFT JOIN invoices i ON i.trip_id=t.id AND i.provider_id=b.provider_id
    WHERE b.provider_id=$1 ORDER BY b.created_at DESC`,
    [id]
  );
  for (const b of bookings) {
    b.options = recommend(b, vehicles);
    const point = b.history.find((e) => e.lat != null && e.lng != null);
    const delay = b.history.find((e) => e.notes?.startsWith('Delay +'));
    const minutes = Number(delay?.notes.match(/^Delay \+(\d+)/)?.[1] || 0);
    const arrival =
      point && b.destLat != null && b.destLng != null
        ? Date.parse(point.at) +
          ((haversineKm(+point.lat, +point.lng, +b.destLat, +b.destLng) * 1.25) /
            DEFAULT_SPEED_KMH) *
            3600000
        : Date.parse(b.targetDeliveryDate);
    b.eta = new Date(arrival + minutes * 60000);
  }
  return { bookings, vehicles, availableDriverCount: availableDriverResult.rows[0].count };
}
const read = asyncHandler(async (req, res) =>
  res.json({ success: true, data: await dashboard(pgPool, req.user) })
);
const input = z
  .object({
    action: z.enum(['dispatch', 'reassign', 'delay', 'breakdown']),
    vehicleId: z.string().uuid().optional(),
    driverId: z.string().uuid().optional(),
    tripId: z.string().uuid().optional(),
    minutes: z.number().int().min(1).max(1440).optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .strict();

async function operate(db, actor, bookingId, data) {
  const pid = await provider(db, actor, true);
  const {
    rows: [b],
  } = await db.query(
    `SELECT ${fields},b.status,b.trip_id ${source}
    WHERE b.id=$1 AND b.provider_id=$2 FOR UPDATE OF b`,
    [bookingId, pid]
  );
  if (!b) throw new ApiError(404, 'Booking not found in this fleet.');
  if (b.status !== 'CONFIRMED')
    throw new ApiError(409, 'Only confirmed bookings can be dispatched.');
  const { action, notes, minutes } = data;
  const {
    rows: [trip],
  } = await db.query(`SELECT * FROM trips WHERE booking_id=$1 AND provider_id=$2 FOR UPDATE`, [
    b.id,
    pid,
  ]);
  if (
    action === 'dispatch'
      ? trip || b.trip_id
      : !trip ||
        trip.id !== data.tripId ||
        !['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'].includes(trip.status)
  ) {
    throw new ApiError(409, 'Shipment changed. Refresh the console.');
  }
  let message,
    tripId = trip?.id;
  if (action === 'delay' || action === 'breakdown') {
    if (!notes || (action === 'delay' && !minutes))
      throw new ApiError(400, 'Include incident details and delay duration.');
    message = action === 'delay' ? 'Delay +' + minutes + ' min. ' + notes : 'Breakdown. ' + notes;
    if (action === 'breakdown')
      await db.query(
        "UPDATE vehicles SET status='MAINTENANCE',updated_at=now() WHERE id=$1 AND provider_id=$2",
        [trip.vehicle_id, pid]
      );
  } else {
    const vehicleId = data.vehicleId || b.vehicleId;
    await db.query('SELECT id FROM vehicles WHERE id=$1 AND provider_id=$2 FOR UPDATE', [
      vehicleId,
      pid,
    ]);
    await db.query('SELECT id FROM drivers WHERE id=$1 AND provider_id=$2 FOR UPDATE', [
      data.driverId,
      pid,
    ]);
    const option = recommend(b, await fleet(db, pid)).find(
      (v) => v.id === vehicleId && v.driverId === data.driverId
    );
    if (!option)
      throw new ApiError(
        409,
        'Pair unavailable, incompatible or over capacity. Refresh the fleet.'
      );
    if (trip) {
      await db.query(
        "UPDATE drivers SET availability='AVAILABLE',current_shipment_id=NULL,updated_at=now() WHERE id=$1 AND provider_id=$2 AND current_shipment_id=$3",
        [trip.driver_id, pid, b.requestId]
      );
      await db.query('UPDATE trips SET vehicle_id=$1,driver_id=$2,updated_at=now() WHERE id=$3', [
        vehicleId,
        data.driverId,
        trip.id,
      ]);
    } else {
      const {
        rows: [newTrip],
      } = await db.query(
        `INSERT INTO trips(booking_id,request_id,farmer_id,provider_id,vehicle_id,driver_id,status,workflow_stage)
        VALUES($1,$2,$3,$4,$5,$6,'ASSIGNED','ASSIGNED') RETURNING id`,
        [b.id, b.requestId, b.requesterId, pid, vehicleId, data.driverId]
      );
      tripId = newTrip.id;
      await db.query("UPDATE transport_requests SET status='IN_TRANSIT' WHERE id=$1", [b.requestId]);
    }
    if (b.vehicleId !== vehicleId)
      await db.query(
        `UPDATE vehicles SET status='AVAILABLE',updated_at=now()
      WHERE id=$1 AND provider_id=$2 AND status IN ('ASSIGNED','IN_SERVICE')`,
        [b.vehicleId, pid]
      );
    await db.query("UPDATE vehicles SET status='IN_SERVICE',updated_at=now() WHERE id=$1", [
      vehicleId,
    ]);
    await db.query(
      "UPDATE drivers SET availability='ON_TRIP',current_shipment_id=$1,updated_at=now() WHERE id=$2",
      [b.requestId, data.driverId]
    );
    await db.query('UPDATE bookings SET vehicle_id=$1,trip_id=$2,updated_at=now() WHERE id=$3', [
      vehicleId,
      tripId,
      b.id,
    ]);
    message =
      (trip ? 'Reassigned to ' : 'Dispatched to ') +
      option.driverName +
      ' / ' +
      option.licensePlate;
  }
  await db.query(
    `INSERT INTO tracking_events(trip_id,booking_id,request_id,farmer_id,provider_id,event_type,notes,recorded_by,occurred_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,now())`,
    [
      tripId,
      b.id,
      b.requestId,
      b.requesterId,
      pid,
      action === 'dispatch' ? 'EN_ROUTE' : 'EXCEPTION',
      message,
      actor._id,
    ]
  );
  return tripId;
}
async function change(actor, id, body) {
  const parsed = input.safeParse(body);
  if (!parsed.success || !z.string().uuid().safeParse(id).success)
    throw new ApiError(400, 'Invalid dispatch details.');
  const db = await pgPool.connect();
  try {
    await db.query('BEGIN');
    const tripId = await operate(db, actor, id, parsed.data);
    await db.query('COMMIT');
    if (['dispatch', 'reassign'].includes(parsed.data.action)) {
      await notifyDriverAssignment(tripId);
    }
    return tripId;
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
}
const update = asyncHandler(async (req, res) => {
  const tripId = await change(req.user, req.params.id, req.body);
  res.json({ success: true, data: { tripId } });
});
module.exports = { read, update, change, operate, dashboard, recommend };

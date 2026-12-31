'use strict';

const { pgPool } = require('../../config/postgres');
const TripRepo = require('../../db/repositories/trip.repository');
const ApiError = require('../../utils/ApiError');

module.exports = async function completeDelivery(trip, actor, proof, remarks = '') {
  const db = await pgPool.connect();
  try {
    await db.query('BEGIN');
    // Match the booking then trip lock order used by dispatch and reassignment.
    const { rows: [booking] } = await db.query(
      'SELECT * FROM bookings WHERE id=$1 FOR UPDATE', [trip.bookingId]);
    const { rows: [current] } = await db.query(
      'SELECT * FROM trips WHERE id=$1 FOR UPDATE', [trip.id]);
    if (!current || current.status !== 'IN_PROGRESS' || current.workflow_stage !== 'AT_DELIVERY'
        || current.delivery_is_confirmed || booking?.status !== 'CONFIRMED')
      throw new ApiError(409, 'Shipment changed. Refresh the trip.');
    const driver = await db.query(
      `UPDATE drivers SET availability='AVAILABLE',current_shipment_id=NULL,total_trips=total_trips+1
       WHERE id=$1 AND user_id=$2 AND is_active AND NOT is_deleted
       AND (current_shipment_id IS NULL OR current_shipment_id=$3)`,
      [current.driver_id, actor._id, current.request_id]);
    if (!driver.rowCount) throw new ApiError(403, 'Only the current driver can deliver.');
    const request = await db.query(
      `UPDATE transport_requests SET status='DELIVERED'
       WHERE id=$1 AND quantity_tonnes*1000 >= $2 AND status IN ('BOOKED','IN_TRANSIT')`,
      [current.request_id, proof.deliveredQuantityKg]);
    if (!request.rowCount) throw new ApiError(422, 'Check shipment weight and request status.');
    await db.query(`UPDATE trips SET status='DELIVERED',workflow_stage='DELIVERED',delivered_at=now(),
      delivery_confirmed_at=now(),delivery_is_confirmed=true,delivery_confirmed_by=$2,
      delivery_notes=$3,delivery_confirmation_notes=$3,delivery_proof_url=$4,delivered_quantity_kg=$5
      WHERE id=$1`, [trip.id, actor._id, remarks, proof.proofUrl, proof.deliveredQuantityKg]);
    await db.query("UPDATE bookings SET status='COMPLETED',completed_at=now() WHERE id=$1", [booking.id]);
    await db.query("UPDATE vehicles SET status='AVAILABLE' WHERE id=$1 AND status IN ('IN_SERVICE','ASSIGNED')",
      [current.vehicle_id]);
    await db.query(`INSERT INTO tracking_events
      (trip_id,booking_id,request_id,farmer_id,provider_id,event_type,notes,recorded_by)
      SELECT id,booking_id,request_id,farmer_id,provider_id,'DELIVERED',$2,$3 FROM trips WHERE id=$1`,
      [trip.id, remarks, actor._id]);
    // Preserve existing invoices and leave unpriced historic trips for manual billing.
    const amount = booking.agreed_cost ?? booking.estimated_cost;
    if (amount != null) {
      await db.query(`INSERT INTO invoices
        (trip_id,booking_id,request_id,farmer_id,provider_id,invoice_number,line_items,
         subtotal,total_amount,status,issued_at,due_date,pod_url,pod_uploaded_at)
        SELECT id,booking_id,request_id,farmer_id,provider_id,'INV-'||id,
          jsonb_build_array(jsonb_build_object('description','Freight','quantity',1,'unitPrice',$2::numeric,'amount',$2::numeric)),
          $2,$2,'ISSUED',now(),now()+interval '14 days',$3,now() FROM trips WHERE id=$1
        ON CONFLICT DO NOTHING`, [trip.id, amount, proof.proofUrl]);
    }
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
  return TripRepo.findById(trip.id);
};

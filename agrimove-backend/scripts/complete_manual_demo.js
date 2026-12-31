'use strict';

// Adds the dispatch queue and cancelled-booking examples through backend services.
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
if (process.env.NODE_ENV === 'production') throw new Error('Demo seed is local only.');
process.env.PG_DATABASE = 'agrimove_manual';
const { pgPool } = require('../src/config/postgres');
const TRRepo = require('../src/db/repositories/transport_request.repository');
const requests = require('../src/modules/transportRequests/transportRequest.service');
const quotations = require('../src/modules/quotations/quotation.service');
const bookings = require('../src/modules/bookings/booking.service');

async function main() {
  const { rows: [target] } = await pgPool.query(
    'SELECT current_database() AS db, host(inet_server_addr()) AS host');
  if (target.db !== 'agrimove_manual' || !['::1', '127.0.0.1'].includes(target.host))
    throw new Error('Refusing to seed a non-local agrimove_manual database.');
  const { rows: [agentRow] } = await pgPool.query(
    `SELECT u.id,u.email,u.role FROM users u JOIN logistics_providers p ON p.user_id=u.id
     WHERE u.email='agent@agrimove.example' AND u.role='AGENT' AND u.status='ACTIVE'
       AND NOT u.is_deleted AND p.is_active AND p.verification_status='VERIFIED' AND NOT p.is_deleted`);
  if (!agentRow) throw new Error('Active verified demo Agent account was not found.');
  const agent = { _id: agentRow.id, email: agentRow.email, role: agentRow.role };
  const used = new Set();
  const all = await TRRepo.list({ page: 1, limit: 100, sort: 'created_at', order: 'asc' });
  const candidates = [];
  for (const request of all.data) {
    if (!['OPEN', 'MATCHED'].includes(request.status) || request.bookingId ||
        new Date(request.deliveryDeadline) <= new Date()) continue;
    const { rows: quotes } = await pgPool.query(
      'SELECT id FROM quotations WHERE transport_request_id=$1 LIMIT 1', [request.id]);
    if (quotes.length) continue;
    candidates.push(request);
  }
  if (candidates.length < 3) throw new Error('Need three unquoted open requests to seed dispatch/cancellation examples.');

  const futurePickup = new Date(Date.now() + 60 * 60 * 1000);
  const deadline = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  const makeQuotation = async (request, label, accept) => {
    const farmerId = typeof request.requesterId === 'object'
      ? (request.requesterId.id || request.requesterId._id) : request.requesterId;
    const farmer = { _id: farmerId, role: 'FARMER', email: 'farmer@agrimove.example' };
    if (request.status === 'OPEN') {
      await requests.updateRequest(request.id, {
        requestedPickupTime: futurePickup,
        deliveryDeadline: deadline,
        notes: `MANUAL-DEMO:${label}`,
      }, farmerId);
    }
    used.add(request.id);
    const quote = await quotations.createQuotation(agent._id, {
      transportRequestId: request.id,
      proposedPrice: 3200 + used.size * 250,
      notes: `AgriMove demo freight offer (${label})`,
    }, agent);
    if (accept) await quotations.updateQuotationStatus(quote.id || quote._id, 'ACCEPTED', farmer);
    else await quotations.updateQuotationStatus(quote.id || quote._id, 'REJECTED', farmer);
    return { request, farmer };
  };

  const markers = await pgPool.query(
    `SELECT b.id FROM bookings b JOIN logistics_providers p ON p.id=b.provider_id
     JOIN users u ON u.id=p.user_id WHERE u.email='agent@agrimove.example'
       AND b.status='CONFIRMED' AND b.trip_id IS NULL`);
  const existingDispatches = markers.rows;
  for (const request of candidates) {
    if (existingDispatches.length >= 2) break;
    if (used.has(request.id)) continue;
    await makeQuotation(request, 'dispatch-queue', true);
    existingDispatches.push({});
  }
  if (existingDispatches.length < 2) throw new Error('Could not establish two confirmed dispatch bookings.');

  const cancelAlready = await pgPool.query(
    `SELECT b.id FROM bookings b JOIN transport_requests r ON r.id=b.request_id
     WHERE b.status='CANCELLED' AND b.cancellation_reason='Demo booking cancelled by farmer' LIMIT 1`);
  if (!cancelAlready.rowCount) {
    const request = candidates.find(r => !used.has(r.id));
    if (!request) throw new Error('No request left for the cancelled booking example.');
    const { farmer } = await makeQuotation(request, 'cancelled-booking', true);
    const { rows: [booking] } = await pgPool.query(
      'SELECT id FROM bookings WHERE request_id=$1', [request.id]);
    await bookings.updateBookingStatus(booking.id, 'CANCELLED', {
      actorId: farmer._id, actorRole: 'FARMER', reason: 'Demo booking cancelled by farmer',
    });
  }
  console.log(JSON.stringify({ database: target.db, dispatchBookings: 2, cancelledBooking: true }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => pgPool.end());

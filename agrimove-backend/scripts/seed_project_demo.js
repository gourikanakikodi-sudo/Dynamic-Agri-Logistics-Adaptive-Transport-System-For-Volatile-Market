'use strict';

// Add the Agent's Karnataka freight run to an existing project demo.
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { pgPool } = require('../src/config/postgres');
const { randomUUID } = require('crypto');
const bcrypt = require('bcryptjs');
const fleet = [
  ['KA09MJ4821', 'Tata', '407 Gold', 'MINI_TRUCK', 2.3, 'Mahesh Urs', 'Mysuru'],
  ['KA07AB6183', 'Mahindra', 'Bolero Pik-Up', 'PICKUP_VAN', 1.5, 'Shilpa Reddy', 'Mandya'],
  ['KA26C7318', 'BharatBenz', '1917R', 'TRUCK', 11, 'Basappa Patil', 'Hubballi'],
  ['KA22D3167', 'Eicher', 'Pro 2059', 'TRUCK', 3.5, 'Praveen Naik', 'Belagavi'],
  [
    'KA10B8294',
    'Tata',
    'Intra V30 Reefer',
    'REFRIGERATED_TRUCK',
    1,
    'Ravi Kumar',
    'Chamarajanagar',
  ],
];
const coords = {
  Mysuru: [12.3, 76.64],
  Bengaluru: [13.023, 77.55],
  Kolar: [13.136, 78.129],
  Gadag: [15.43, 75.63],
  Hubballi: [15.36, 75.12],
  Belagavi: [15.85, 74.5],
  Dharwad: [15.46, 75.01],
  Chamarajanagar: [11.925, 76.94],
  Bagalkot: [16.18, 75.7],
  Mandya: [12.52, 76.9],
  Srirangapatna: [12.42, 76.69],
  Hoskote: [13.07, 77.79],
  Annigeri: [15.43, 75.43],
  Kittur: [15.6, 74.78],
  Nanjangud: [12.12, 76.68],
  Lokapur: [16.17, 75.36],
};
const loads = [
  // Catalog name, display name, kg, origin, destination, freight, fleet, waypoint, hours since pickup, payment
  ['Rice (Paddy)', 'Paddy', 2000, 'Mysuru', 'Bengaluru', 5500, 0, 'Srirangapatna', 0.6, 'DRAFT'],
  ['Tomato', 'Tomato', 500, 'Kolar', 'Bengaluru', 2800, 1, 'Hoskote', 52, 'PAID'],
  ['Onion', 'Onion', 800, 'Gadag', 'Hubballi', 3200, 2, 'Annigeri', 245, 'OVERDUE'],
  ['Maize (Corn)', 'Maize', 1800, 'Belagavi', 'Dharwad', 4500, 3, 'Kittur', 1, 'DRAFT'],
  ['Banana', 'Banana', 600, 'Chamarajanagar', 'Mysuru', 2500, 4, 'Nanjangud', 0.9, 'DRAFT'],
  ['Wheat', 'Wheat', 5000, 'Bagalkot', 'Belagavi', 8500, 2, 'Lokapur', 78, 'ISSUED'],
  ['Ragi', 'Ragi', 900, 'Mandya', 'Bengaluru', 3800, 1, null, -18, null],
];
const key = (i) => 'a671e026-0000-4000-8000-00000000000' + i;
async function seed(db) {
  const rows = async (sql, args) => (await db.query(sql, args)).rows;
  const [target] = await rows('select current_database() as db,host(inet_server_addr()) as host');
  if (
    process.env.NODE_ENV === 'production' ||
    target.db !== 'agrimove_manual' ||
    !['127.0.0.1', '::1'].includes(target.host)
  )
    throw Error('Local demo only');
  await db.query('BEGIN');
  await db.query("select pg_advisory_xact_lock(hashtext('agent-karnataka-freight'))");
  const [p] = await rows(`select p.id from logistics_providers p join users u on u.id=p.user_id
    where u.email='agent@agrimove.example' and u.role='AGENT' and u.status='ACTIVE' and not u.is_deleted
    and p.is_active and not p.is_deleted and p.verification_status='VERIFIED' for update of p`);
  if (!p) throw Error('Verified demo provider required');
  const provider_id = p.id;
  const existing = await rows('select id from transport_requests where id=any($1::uuid[])', [
    loads.map((_, i) => key(i)),
  ]);
  if (existing.length) {
    if (existing.length !== loads.length) throw Error('Partial batch detected');
    await db.query('COMMIT');
    return console.log('Karnataka run already seeded. No changes.');
  }
  async function add(table, data) {
    const fields = Object.keys(data);
    return (
      await rows(
        `insert into ${table} (${fields}) values (${fields.map((_, i) => '$' + (i + 1))}) returning id`,
        Object.values(data)
      )
    )[0].id;
  }
  const now = Date.now(),
    ago = (h) => new Date(now - h * 3600000);
  const pairs = [];
  for (const [i, [plate, make, model, type, tons, name, city]] of fleet.entries()) {
    const created_at = ago(720),
      [lat, lng] = coords[city];
    const user_id = await add('users', {
      full_name: name,
      email: 'dispatch.ka' + i + '@agrimove.example',
      phone: '984562010' + i,
      role: 'DRIVER',
      allowed_roles: ['DRIVER'],
      password_hash: await bcrypt.hash(randomUUID(), 12),
      status: 'ACTIVE',
      address_city: city,
      address_state: 'Karnataka',
      created_at,
    });
    const vehicle_id = await add('vehicles', {
      provider_id,
      registration_number: plate,
      make,
      model_name: model,
      year: 2022 + (i % 3),
      vehicle_type: type,
      capacity_weight_tons: tons,
      status: i === 1 ? 'ASSIGNED' : i === 2 ? 'AVAILABLE' : 'IN_SERVICE',
      created_at,
    });
    const driver_id = await add('drivers', {
      user_id,
      provider_id,
      assigned_vehicle_id: vehicle_id,
      license_number: plate.slice(0, 4) + '2018000472' + i,
      license_type: 'HMV',
      license_expiry: ago(-24000),
      verification_status: 'VERIFIED',
      is_active: true,
      availability: 'AVAILABLE',
      total_trips: [0, 1, 2, 0, 0][i],
      current_location_lat: lat,
      current_location_lng: lng,
      current_location_updated_at: ago(0.1),
      created_at,
    });
    await db.query('update vehicles set assigned_driver_id=$1 where id=$2', [
      driver_id,
      vehicle_id,
    ]);
    pairs.push({ driver_id, vehicle_id, user_id, type });
  }
  for (const [
    i,
    [catalog, crop_name, kg, from, to, fare, k, via, hours, payment],
  ] of loads.entries()) {
    let [farmer] = await rows(
      "select id from users where role='FARMER' and status='ACTIVE' and not is_deleted and phone=$1",
      [
        [
          '9000000002',
          '9845110004',
          '9845110005',
          '9845110002',
          '9845110003',
          '9845110005',
          '9845110001',
        ][i],
      ]
    );
    if (!farmer) {
      [farmer] = await rows(
        "select id from users where email='farmer@agrimove.example' and role='FARMER' and status='ACTIVE' and not is_deleted"
      );
    }
    const [c] = await rows('select * from crops where name=$1 and is_active', [catalog]);
    if (!farmer || !c) throw Error('Missing demo farmer or crop for ' + catalog);
    const { vehicle_id, driver_id, user_id, type } = pairs[k];
    const time = (h) => ago(hours - h),
      done = hours > 10,
      active = payment === 'DRAFT';
    const duration = [4, 2.5, 1.6, 2.4, 2, 5, 3][i];
    const [pickup_lat, pickup_lng] = coords[from],
      [destination_lat, destination_lng] = coords[to];
    const request_id = await add('transport_requests', {
      id: key(i),
      requester_id: farmer.id,
      crop_id: c.id,
      crop_name,
      crop_category: c.category,
      perishability_level: c.perishability_level,
      quantity_tonnes: kg / 1000,
      pickup_city: from,
      pickup_address: from + ' APMC yard',
      pickup_lat,
      pickup_lng,
      pickup_state: 'Karnataka',
      destination_city: to,
      destination_address: to + ' wholesale market',
      destination_lat,
      destination_lng,
      destination_state: 'Karnataka',
      requested_pickup_time: time(0),
      delivery_deadline: time(duration + 1),
      preferred_vehicle_type: type,
      budget_max: fare + 500,
      status: done ? 'DELIVERED' : active ? 'IN_TRANSIT' : 'BOOKED',
      created_at: time(-28),
    });
    const base_price = [5000, 2500, 3200, 4000, 2000, 8500, 3800][i],
      dynamic_multiplier = fare / base_price;
    const pricing_breakdown = JSON.stringify({
      run: 'Karnataka demo',
      basePrice: base_price,
      multiplier: dynamic_multiplier,
    });
    const pricing = { base_price, dynamic_multiplier, pricing_breakdown };
    await add('quotations', {
      transport_request_id: request_id,
      provider_id,
      proposed_price: fare,
      status: 'ACCEPTED',
      created_at: time(-25),
    });
    const ref = { provider_id, request_id, farmer_id: farmer.id };
    const booking_id = await add('bookings', {
      ...ref,
      vehicle_id,
      estimated_cost: fare,
      agreed_cost: fare,
      ...pricing,
      status: done ? 'COMPLETED' : active ? 'CONFIRMED' : 'PENDING',
      created_at: time(-22),
      confirmed_at: payment ? time(-20) : null,
      completed_at: done ? time(duration) : null,
    });
    await db.query('update transport_requests set booking_id=$1 where id=$2', [
      booking_id,
      request_id,
    ]);
    if (!payment) continue;
    const trip_id = await add('trips', {
      ...ref,
      booking_id,
      vehicle_id,
      driver_id,
      status: done ? 'DELIVERED' : 'IN_PROGRESS',
      workflow_stage: done ? 'COMPLETED' : 'IN_TRANSIT',
      created_at: time(-10),
      accepted_at: time(-8),
      started_at: time(0),
      delivered_at: done ? time(duration) : null,
      delivery_is_confirmed: done,
      delivery_confirmed_by: done ? farmer.id : null,
      delivery_confirmed_at: done ? time(duration + 0.1) : null,
      delivery_notes: done ? 'Received at ' + to + ' wholesale market' : null,
    });
    await db.query('update bookings set trip_id=$1 where id=$2', [trip_id, booking_id]);
    const events = [
      ['AT_PICKUP', from, -0.3],
      ['PICKED_UP', from, 0],
      ['IN_TRANSIT', via, done ? duration / 2 : hours - 0.1],
    ];
    if (done) events.push(['AT_DELIVERY', to, duration - 0.2], ['DELIVERED', to, duration]);
    else
      await db.query(
        `update drivers set availability='ON_TRIP',current_shipment_id=$1,
      current_location_lat=$2,current_location_lng=$3,current_location_updated_at=$4 where id=$5`,
        [request_id, ...coords[via], ago(0.1), driver_id]
      );
    for (const [event_type, place, h] of events) {
      const [location_lat, location_lng] = coords[place];
      await add('tracking_events', {
        ...ref,
        booking_id,
        trip_id,
        event_type,
        location_lat,
        location_lng,
        location_address: place + ', Karnataka',
        recorded_by: user_id,
        occurred_at: time(h),
        created_at: time(h),
      });
    }
    await add('invoices', {
      ...ref,
      booking_id,
      trip_id,
      invoice_number: 'INV-KA-OPS-00' + (i + 1),
      line_items: JSON.stringify([
        {
          description: crop_name + ' freight from ' + from + ' to ' + to,
          quantity: 1,
          unitPrice: fare,
          total: fare,
        },
      ]),
      subtotal: fare,
      total_amount: fare,
      status: payment,
      currency: 'INR',
      created_at: time(done ? duration + 0.2 : 0.1),
      issued_at: done ? time(duration + 0.3) : null,
      due_date: done ? time(duration + 168) : null,
      paid_at: payment === 'PAID' ? time(24) : null,
    });
  }
  await db.query('COMMIT');
  console.log('Added 5 fleet pairs, 7 requests and bookings, 6 trips and invoices.');
}
pgPool
  .connect()
  .then(async (db) => {
    try {
      await seed(db);
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    } finally {
      db.release();
    }
  })
  .catch((e) => {
    console.error(e.message, e.constraint || '');
    process.exitCode = 1;
  })
  .finally(() => pgPool.end());

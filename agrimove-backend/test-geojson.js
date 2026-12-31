'use strict';

/**
 * Minimal GeoJSON fix verification — run standalone, no server needed.
 * node test-geojson.js
 */

process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/agrimove_test';
process.env.JWT_ACCESS_SECRET  = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
process.env.JWT_REFRESH_SECRET = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
process.env.SMTP_USER = 't@t.com';
process.env.SMTP_PASS = 'x';

const mongoose = require('mongoose');
let passed = 0;
let failed = 0;

const ok  = (msg) => { console.log('  PASS:', msg); passed++; };
const fail = (msg) => { console.error('  FAIL:', msg); failed++; };

const run = async () => {
  await mongoose.connect('mongodb://127.0.0.1:27017/agrimove_test');
  console.log('DB connected\n');

  // Clean slate
  const db = mongoose.connection.db;
  await db.collection('users').deleteMany({});
  await db.collection('drivers').deleteMany({});
  await db.collection('logisticsproviders').deleteMany({});
  // Drop and let Mongoose recreate as sparse
  try { await db.collection('users').dropIndex('address.coordinates_2dsphere'); } catch(_) {}
  try { await db.collection('drivers').dropIndex('currentLocation_2dsphere'); } catch(_) {}

  // Load models (triggers index sync)
  const User            = require('./src/modules/users/user.model');
  const Driver          = require('./src/modules/drivers/driver.model');
  const LogisticsProvider = require('./src/modules/logistics/logisticsProvider.model');

  // Wait briefly for index sync
  await new Promise(r => setTimeout(r, 1500));

  // ── TEST 1: User WITHOUT coordinates ─────────────────────────────────────
  console.log('TEST 1: User without coordinates');
  try {
    const u1 = new User({
      fullName: 'No Coords User',
      email:    'nocoords@test.com',
      phone:    '9111111101',
      password: 'TestPass1',
      role:     'FARMER',
    });
    await u1.save();
    const raw = await db.collection('users')
      .findOne({ email: 'nocoords@test.com' }, { projection: { address: 1 } });
    console.log('  Stored address:', JSON.stringify(raw.address));
    if (raw.address && 'coordinates' in raw.address) {
      fail('coordinates key must be absent when not provided');
    } else {
      ok('coordinates key is absent (no invalid GeoJSON)');
    }
  } catch (e) {
    fail('User creation without coordinates threw: ' + e.message);
  }

  // ── TEST 2: User WITH valid coordinates ───────────────────────────────────
  console.log('\nTEST 2: User with valid GeoJSON coordinates');
  try {
    const u2 = new User({
      fullName: 'With Coords User',
      email:    'withcoords@test.com',
      phone:    '9111111102',
      password: 'TestPass1',
      role:     'FARMER',
      address:  {
        city:        'Pune',
        state:       'Maharashtra',
        coordinates: { type: 'Point', coordinates: [73.8567, 18.5204] },
      },
    });
    await u2.save();
    const raw = await db.collection('users')
      .findOne({ email: 'withcoords@test.com' }, { projection: { address: 1 } });
    console.log('  Stored address:', JSON.stringify(raw.address));
    const c = raw.address && raw.address.coordinates;
    if (c && c.type === 'Point' && Array.isArray(c.coordinates) && c.coordinates.length === 2) {
      ok('Valid GeoJSON Point stored correctly: ' + JSON.stringify(c));
    } else {
      fail('GeoJSON not stored correctly: ' + JSON.stringify(c));
    }
  } catch (e) {
    fail('User creation with valid coordinates threw: ' + e.message);
  }

  // ── TEST 3: 2dsphere geo query ────────────────────────────────────────────
  console.log('\nTEST 3: 2dsphere $nearSphere query');
  try {
    const nearQuery = {
      'address.coordinates': {
        $nearSphere: {
          $geometry:    { type: 'Point', coordinates: [73.8567, 18.5204] },
          $maxDistance: 5000,
        },
      },
    };
    const results = await User.find(nearQuery).lean();
    console.log('  Near query count:', results.length);
    if (results.length >= 1) {
      ok('2dsphere geo query returned ' + results.length + ' result(s)');
    } else {
      fail('2dsphere geo query returned 0 results (expected 1)');
    }
  } catch (e) {
    fail('2dsphere geo query threw: ' + e.message);
  }

  // ── TEST 4: Partial/invalid coordinates stripped by pre-save hook ─────────
  console.log('\nTEST 4: Invalid/partial coordinates stripped');
  try {
    const u3 = new User({
      fullName: 'Bad Coords User',
      email:    'badcoords@test.com',
      phone:    '9111111103',
      password: 'TestPass1',
      role:     'FARMER',
      address:  { city: 'Mumbai', coordinates: { type: 'Point' } }, // Missing array
    });
    await u3.save();
    const raw = await db.collection('users')
      .findOne({ email: 'badcoords@test.com' }, { projection: { address: 1 } });
    console.log('  Stored address:', JSON.stringify(raw.address));
    if (raw.address && raw.address.coordinates !== undefined) {
      fail('Partial coordinates should be stripped, got: ' + JSON.stringify(raw.address.coordinates));
    } else {
      ok('Partial coordinates stripped correctly');
    }
  } catch (e) {
    fail('Partial coordinates test threw unexpectedly: ' + e.message);
  }

  // ── TEST 5: Driver WITHOUT currentLocation ────────────────────────────────
  console.log('\nTEST 5: Driver without currentLocation');
  try {
    const prov = await LogisticsProvider.create({
      userId:             new mongoose.Types.ObjectId(),
      providerType:       'FLEET_OPERATOR',
      companyName:        'Test Provider Co',
      ownerName:          'Test Owner',
      contactEmail:       'testprov@test.com',
      contactPhone:       '9111111100',
      serviceZones:       ['Pune'],
      verificationStatus: 'VERIFIED',
      isActive:           true,
    });

    const farmerUser = await User.findOne({ email: 'nocoords@test.com' }).lean();
    const d1 = new Driver({
      userId:        farmerUser._id,
      providerId:    prov._id,
      licenseNumber: 'MH0120000001234',
      licenseType:   'HMV',
      licenseExpiry: new Date('2029-06-30'),
    });
    await d1.save();
    const rawD = await db.collection('drivers')
      .findOne({ _id: d1._id }, { projection: { currentLocation: 1 } });
    console.log('  Stored currentLocation:', rawD.currentLocation);
    if (rawD.currentLocation !== undefined && rawD.currentLocation !== null) {
      fail('currentLocation must be absent on new driver, got: ' + JSON.stringify(rawD.currentLocation));
    } else {
      ok('currentLocation absent on new driver (no invalid GeoJSON)');
    }
  } catch (e) {
    fail('Driver creation without location threw: ' + e.message);
  }

  // ── TEST 6: Driver updateLocation via $set ────────────────────────────────
  console.log('\nTEST 6: Driver updateLocation via findByIdAndUpdate');
  try {
    const d1 = await Driver.findOne({ licenseNumber: 'MH0120000001234' });
    const newLocation = { type: 'Point', coordinates: [73.8567, 18.5204], updatedAt: new Date() };
    await Driver.findByIdAndUpdate(d1._id, { $set: { currentLocation: newLocation } });
    const rawD = await db.collection('drivers')
      .findOne({ _id: d1._id }, { projection: { currentLocation: 1 } });
    console.log('  After update:', JSON.stringify(rawD.currentLocation));
    if (rawD.currentLocation && rawD.currentLocation.type === 'Point' &&
        Array.isArray(rawD.currentLocation.coordinates)) {
      ok('currentLocation stored correctly after update');
    } else {
      fail('currentLocation not stored correctly: ' + JSON.stringify(rawD.currentLocation));
    }
  } catch (e) {
    fail('Driver updateLocation threw: ' + e.message);
  }

  // ── TEST 7: Second driver creation (confirms index doesn't block) ─────────
  console.log('\nTEST 7: Second driver without location (index should not block)');
  try {
    const withCoordsUser = await User.findOne({ email: 'withcoords@test.com' }).lean();
    const prov = await LogisticsProvider.findOne({ contactEmail: 'testprov@test.com' }).lean();
    const d2 = new Driver({
      userId:        withCoordsUser._id,
      providerId:    prov._id,
      licenseNumber: 'KA0120000005678',
      licenseType:   'LMV',
      licenseExpiry: new Date('2028-01-01'),
    });
    await d2.save();
    ok('Second driver created without currentLocation — no index error');
  } catch (e) {
    fail('Second driver creation threw: ' + e.message);
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════');
  console.log('  GeoJSON Tests: ' + passed + ' passed  |  ' + failed + ' failed');
  console.log('══════════════════════════════════════════\n');

  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
};

run().catch(e => {
  console.error('Test runner error:', e);
  process.exit(1);
});

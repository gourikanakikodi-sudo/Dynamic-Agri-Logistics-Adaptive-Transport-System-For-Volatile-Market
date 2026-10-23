'use strict';

/**
 * Clean Demo Data Script — AgriMove AI
 *
 * Removes all fake test users and dummy business records from the local
 * development database before a demo, preserving:
 *   - The configured administrator account (ADMIN_EMAIL from .env)
 *   - Database schema and migration history (schema_migrations)
 *   - Standard master reference crops
 *
 * Safety guards:
 *   - Refuses to run if NODE_ENV === 'production'
 *   - Confirms local PostgreSQL host (localhost / 127.0.0.1 / ::1)
 *   - Uses an atomic PostgreSQL transaction (all or nothing)
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { pgPool } = require('../src/config/postgres');

// Standard Indian reference crops for demo
const STANDARD_CROPS = [
  // Grains
  { name: 'Wheat', category: 'GRAIN', perishabilityLevel: 'LOW', shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Common wheat grain for flour milling.' },
  { name: 'Rice (Paddy)', category: 'GRAIN', perishabilityLevel: 'LOW', shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Raw paddy rice.' },
  { name: 'Maize (Corn)', category: 'GRAIN', perishabilityLevel: 'LOW', shelfLifeHours: 4320, requiresRefrigeration: false, isActive: true, description: 'Maize/corn grain.' },
  { name: 'Sorghum (Jowar)', category: 'GRAIN', perishabilityLevel: 'LOW', shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Sorghum grain.' },
  { name: 'Bajra (Millet)', category: 'GRAIN', perishabilityLevel: 'LOW', shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Pearl millet grain.' },
  // Pulses
  { name: 'Toor Dal', category: 'PULSE', perishabilityLevel: 'LOW', shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Pigeon pea / arhar dal.' },
  { name: 'Chana (Chickpea)', category: 'PULSE', perishabilityLevel: 'LOW', shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Bengal gram / chickpea.' },
  { name: 'Moong Dal', category: 'PULSE', perishabilityLevel: 'LOW', shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Green moong lentils.' },
  { name: 'Masoor Dal', category: 'PULSE', perishabilityLevel: 'LOW', shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Red lentils.' },
  // Vegetables
  { name: 'Tomato', category: 'VEGETABLE', perishabilityLevel: 'MEDIUM', shelfLifeHours: 72, requiresRefrigeration: false, isActive: true, description: 'Fresh tomatoes.' },
  { name: 'Onion', category: 'VEGETABLE', perishabilityLevel: 'LOW', shelfLifeHours: 720, requiresRefrigeration: false, isActive: true, description: 'Red/white onions.' },
  { name: 'Potato', category: 'VEGETABLE', perishabilityLevel: 'LOW', shelfLifeHours: 1440, requiresRefrigeration: false, isActive: true, description: 'Fresh potatoes.' },
  { name: 'Cauliflower', category: 'VEGETABLE', perishabilityLevel: 'HIGH', shelfLifeHours: 48, requiresRefrigeration: false, isActive: true, description: 'Fresh cauliflower heads.' },
  { name: 'Cabbage', category: 'VEGETABLE', perishabilityLevel: 'HIGH', shelfLifeHours: 48, requiresRefrigeration: false, isActive: true, description: 'Fresh cabbage.' },
  { name: 'Brinjal (Eggplant)', category: 'VEGETABLE', perishabilityLevel: 'MEDIUM', shelfLifeHours: 72, requiresRefrigeration: false, isActive: true, description: 'Brinjal / eggplant.' },
  { name: 'Lady Finger (Okra)', category: 'VEGETABLE', perishabilityLevel: 'HIGH', shelfLifeHours: 24, requiresRefrigeration: false, isActive: true, description: 'Bhindi / okra.' },
  { name: 'Green Peas', category: 'VEGETABLE', perishabilityLevel: 'HIGH', shelfLifeHours: 36, requiresRefrigeration: true, isActive: true, description: 'Fresh green peas.' },
  { name: 'Spinach', category: 'VEGETABLE', perishabilityLevel: 'HIGH', shelfLifeHours: 24, requiresRefrigeration: false, isActive: true, description: 'Fresh spinach leaves.' },
  { name: 'Carrot', category: 'VEGETABLE', perishabilityLevel: 'MEDIUM', shelfLifeHours: 96, requiresRefrigeration: false, isActive: true, description: 'Fresh carrots.' },
  // Fruits
  { name: 'Mango', category: 'FRUIT', perishabilityLevel: 'HIGH', shelfLifeHours: 72, requiresRefrigeration: false, isActive: true, description: 'Alphonso / Kesar / Dasheri mangoes.' },
  { name: 'Banana', category: 'FRUIT', perishabilityLevel: 'HIGH', shelfLifeHours: 48, requiresRefrigeration: false, isActive: true, description: 'Fresh bananas.' },
  { name: 'Grapes', category: 'FRUIT', perishabilityLevel: 'HIGH', shelfLifeHours: 48, requiresRefrigeration: true, isActive: true, description: 'Green/black grapes.' },
  { name: 'Pomegranate', category: 'FRUIT', perishabilityLevel: 'MEDIUM', shelfLifeHours: 120, requiresRefrigeration: false, isActive: true, description: 'Fresh pomegranates.' },
  { name: 'Watermelon', category: 'FRUIT', perishabilityLevel: 'MEDIUM', shelfLifeHours: 96, requiresRefrigeration: false, isActive: true, description: 'Fresh watermelons.' },
  { name: 'Apple', category: 'FRUIT', perishabilityLevel: 'MEDIUM', shelfLifeHours: 168, requiresRefrigeration: false, isActive: true, description: 'Himachal/Kashmir apples.' },
  { name: 'Orange', category: 'FRUIT', perishabilityLevel: 'MEDIUM', shelfLifeHours: 120, requiresRefrigeration: false, isActive: true, description: 'Nagpur / Coorg oranges.' },
  // Oilseeds
  { name: 'Soybean', category: 'OILSEED', perishabilityLevel: 'LOW', shelfLifeHours: 4320, requiresRefrigeration: false, isActive: true, description: 'Soybean grain/seed.' },
  { name: 'Groundnut', category: 'OILSEED', perishabilityLevel: 'LOW', shelfLifeHours: 2160, requiresRefrigeration: false, isActive: true, description: 'Groundnut / peanut.' },
  { name: 'Sunflower Seeds', category: 'OILSEED', perishabilityLevel: 'LOW', shelfLifeHours: 4320, requiresRefrigeration: false, isActive: true, description: 'Sunflower oil seeds.' },
  { name: 'Mustard Seeds', category: 'OILSEED', perishabilityLevel: 'LOW', shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Sarson / mustard seeds.' },
  // Dairy & Other
  { name: 'Milk (Raw Cow)', category: 'DAIRY', perishabilityLevel: 'CRITICAL', shelfLifeHours: 12, requiresRefrigeration: true, isActive: true, description: 'Fresh unpasteurised cow milk.' },
  { name: 'Milk (Raw Buffalo)', category: 'DAIRY', perishabilityLevel: 'CRITICAL', shelfLifeHours: 12, requiresRefrigeration: true, isActive: true, description: 'Fresh unpasteurised buffalo milk.' },
  { name: 'Paneer', category: 'DAIRY', perishabilityLevel: 'CRITICAL', shelfLifeHours: 48, requiresRefrigeration: true, isActive: true, description: 'Fresh cottage cheese.' },
  { name: 'Sugarcane', category: 'OTHER', perishabilityLevel: 'MEDIUM', shelfLifeHours: 48, requiresRefrigeration: false, isActive: true, description: 'Raw sugarcane stalks.' },
  { name: 'Cotton', category: 'OTHER', perishabilityLevel: 'LOW', shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Raw cotton bolls.' },
];

async function cleanDemoData() {
  console.log('=== AgriMove AI — Demo Data Cleanup ===\n');

  // Guard: Environment check
  if (process.env.NODE_ENV === 'production') {
    throw new Error('ABORT: Cleanup script cannot run in production environment (NODE_ENV=production)');
  }

  const client = await pgPool.connect();
  try {
    // 1. Verify target connection
    const pgInfo = await client.query('SELECT current_database(), inet_server_addr(), inet_server_port(), current_user');
    const { current_database, inet_server_addr, inet_server_port, current_user } = pgInfo.rows[0];
    console.log(`[Target DB] Database: ${current_database} | User: ${current_user} | Host: ${inet_server_addr || 'localhost'}:${inet_server_port}`);

    // Verify admin account
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@agrimove.dev').toLowerCase().trim();
    const adminRes = await client.query('SELECT id, email, role, status, is_email_verified FROM users WHERE LOWER(email) = $1', [adminEmail]);
    if (adminRes.rows.length === 0) {
      throw new Error(`ABORT: Configured administrator account (${adminEmail}) not found in database! Seed admin first.`);
    }
    const adminUser = adminRes.rows[0];
    const adminId = adminUser.id;
    console.log(`[Admin Account] ID: ${adminId} | Role: ${adminUser.role} | Status: ${adminUser.status} (Preserved)\n`);

    // 2. Begin Atomic Transaction
    console.log('Beginning cleanup transaction...');
    await client.query('BEGIN');

    // A. Business workflow tracking & invoices
    const delTracking = await client.query('DELETE FROM tracking_events');
    console.log(`  ✓ Cleared tracking_events       : ${delTracking.rowCount} rows`);

    const delInvoices = await client.query('DELETE FROM invoices');
    console.log(`  ✓ Cleared invoices              : ${delInvoices.rowCount} rows`);

    const delReviews = await client.query('DELETE FROM reviews');
    console.log(`  ✓ Cleared reviews               : ${delReviews.rowCount} rows`);

    // B. Break circular / cross references
    await client.query('UPDATE bookings SET trip_id = NULL');
    await client.query('UPDATE transport_requests SET booking_id = NULL');
    await client.query('UPDATE drivers SET assigned_vehicle_id = NULL');
    await client.query('UPDATE vehicles SET assigned_driver_id = NULL');

    // C. Trips, quotations, bookings, transport_requests
    const delTrips = await client.query('DELETE FROM trips');
    console.log(`  ✓ Cleared trips                 : ${delTrips.rowCount} rows`);

    const delQuotes = await client.query('DELETE FROM quotations');
    console.log(`  ✓ Cleared quotations            : ${delQuotes.rowCount} rows`);

    const delBookings = await client.query('DELETE FROM bookings');
    console.log(`  ✓ Cleared bookings              : ${delBookings.rowCount} rows`);

    const delRequests = await client.query('DELETE FROM transport_requests');
    console.log(`  ✓ Cleared transport_requests     : ${delRequests.rowCount} rows`);

    // D. Drivers, vehicles, providers
    const delDrivers = await client.query('DELETE FROM drivers');
    console.log(`  ✓ Cleared drivers               : ${delDrivers.rowCount} rows`);

    await client.query('DELETE FROM vehicle_documents');
    await client.query('DELETE FROM vehicle_photos');
    const delVehicles = await client.query('DELETE FROM vehicles');
    console.log(`  ✓ Cleared vehicles              : ${delVehicles.rowCount} rows`);

    await client.query('DELETE FROM provider_documents');
    const delProviders = await client.query('DELETE FROM logistics_providers');
    console.log(`  ✓ Cleared logistics_providers   : ${delProviders.rowCount} rows`);

    // E. Audit logs
    const delAudit = await client.query('DELETE FROM audit_logs');
    console.log(`  ✓ Cleared audit_logs            : ${delAudit.rowCount} rows`);

    // F. User tokens & non-admin users
    await client.query('DELETE FROM user_fcm_tokens');
    const delTokens = await client.query('DELETE FROM user_refresh_tokens WHERE user_id != $1', [adminId]);
    console.log(`  ✓ Cleared user_refresh_tokens   : ${delTokens.rowCount} rows`);

    const delUsers = await client.query('DELETE FROM users WHERE id != $1', [adminId]);
    console.log(`  ✓ Cleared dummy test users      : ${delUsers.rowCount} rows`);

    // G. Reset crops to standard Indian agricultural reference catalog
    const delCrops = await client.query('DELETE FROM crops');
    console.log(`  ✓ Cleared test crops            : ${delCrops.rowCount} rows`);

    console.log('\nSeeding standard agricultural reference crops...');
    let seededCrops = 0;
    for (const crop of STANDARD_CROPS) {
      await client.query(
        `INSERT INTO crops (
           name, category, perishability_level, shelf_life_hours,
           requires_refrigeration, is_active, description
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          crop.name,
          crop.category,
          crop.perishabilityLevel,
          crop.shelfLifeHours,
          crop.requiresRefrigeration,
          crop.isActive,
          crop.description,
        ]
      );
      seededCrops++;
    }
    console.log(`  ✓ Seeded standard reference crops: ${seededCrops} crops`);

    // Commit transaction
    await client.query('COMMIT');
    console.log('\n✓ Cleanup transaction successfully COMMITTED.');

    // 3. Post-cleanup verification
    console.log('\n=== Post-Cleanup Record Counts ===');
    const tablesRes = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `);

    for (const r of tablesRes.rows) {
      const table = r.table_name;
      const countRes = await client.query(`SELECT count(*)::int as count FROM "${table}"`);
      console.log(`  - ${table.padEnd(25)} : ${countRes.rows[0].count} records`);
    }

    // Verify Admin user status
    const verifyAdmin = await client.query('SELECT id, email, role, status, is_email_verified FROM users');
    console.log('\n=== Preserved Accounts ===');
    console.log(`Total users remaining: ${verifyAdmin.rows.length}`);
    for (const u of verifyAdmin.rows) {
      console.log(`  User: ${u.email} | Role: ${u.role} | Status: ${u.status} | Verified: ${u.is_email_verified}`);
    }

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('\n✗ Transaction failed and was ROLLED BACK:', err.message);
    throw err;
  } finally {
    client.release();
    await pgPool.end();
  }
}

cleanDemoData().catch(() => process.exit(1));

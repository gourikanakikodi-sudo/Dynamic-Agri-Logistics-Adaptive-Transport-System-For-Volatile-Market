'use strict';

/**
 * Demo Stakeholder Data Seeding Script — AgriMove AI
 *
 * Populates realistic, fictional demo accounts for all stakeholder roles:
 *   - Farmers (12)
 *   - Buyers (4)
 *   - Logistics Providers (12)
 *   - Drivers (12, linked to providers and vehicles)
 *   - Agents (12)
 * Total demo users: 52 (preserving existing Administrator)
 *
 * Also creates realistic demo workflow records:
 *   - 5 transport requests across different lifecycle states (OPEN, BOOKED, IN_TRANSIT, DELIVERED)
 *   - Competitive quotations
 *   - Confirmed bookings
 *   - Active & delivered trips with tracking events
 *   - Generated demo invoice
 *
 * Safety & Quality:
 *   - Refuses to run if NODE_ENV === 'production'
 *   - Strictly local development database
 *   - Uses bcrypt hashing (salt rounds = 12)
 *   - Fully idempotent (upserts on unique email / registration / license)
 *   - Outputs Git-ignored demo_credentials.json and DEMO_ACCOUNTS.md
 */

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const bcrypt = require('bcryptjs');
const { pgPool } = require('../src/config/postgres');

const DEMO_PASSWORD = process.env.DEMO_USER_PASSWORD || 'AgriDemo2026!';
const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12;

// ── 1. Farmer Demographic Data (Karnataka Agricultural Hubs) ─────────────────
const FARMERS = [
  { name: 'Ramesh Gowda', email: 'farmer.ramesh@example.com', phone: '9845110001', street: 'Sugar Town Rd, Maddur', city: 'Mandya', state: 'Karnataka', pin: '571428', lng: 76.8967, lat: 12.5244 },
  { name: 'Basavaraj Patil', email: 'farmer.basavaraj@example.com', phone: '9845110002', street: 'Khanapur Highway, Chikkodi', city: 'Belagavi', state: 'Karnataka', pin: '591201', lng: 74.5885, lat: 16.4253 },
  { name: 'Manjunath Hegde', email: 'farmer.manjunath@example.com', phone: '9845110003', street: 'Bhadra River Valley, Thirthahalli', city: 'Shimoga', state: 'Karnataka', pin: '577432', lng: 75.2415, lat: 13.6931 },
  { name: 'Suresh Kumar', email: 'farmer.suresh@example.com', phone: '9845110004', street: 'Horticulture Belt, Srinivasapur', city: 'Kolar', state: 'Karnataka', pin: '563135', lng: 78.2144, lat: 13.3361 },
  { name: 'Ningappa Byali', email: 'farmer.ningappa@example.com', phone: '9845110005', street: 'Krishna Canal Colony, Bilagi', city: 'Bagalkot', state: 'Karnataka', pin: '587116', lng: 75.6200, lat: 16.3477 },
  { name: 'Anand Kulkarni', email: 'farmer.anand@example.com', phone: '9845110006', street: 'Maize Trade Post, Honnali', city: 'Davanagere', state: 'Karnataka', pin: '577217', lng: 75.6441, lat: 14.2464 },
  { name: 'Mallikarjun Biradar', email: 'farmer.mallikarjun@example.com', phone: '9845110007', street: 'Grape Orchards, Tikota', city: 'Vijayapura', state: 'Karnataka', pin: '586130', lng: 75.5218, lat: 16.8524 },
  { name: 'Gangadhar Naikar', email: 'farmer.gangadhar@example.com', phone: '9845110008', street: 'Chilli Market Feeder, Byadgi', city: 'Haveri', state: 'Karnataka', pin: '581106', lng: 75.4856, lat: 14.6806 },
  { name: 'Venkatesh Nayak', email: 'farmer.venkatesh@example.com', phone: '9845110009', street: 'Hassan Belur Road, Salagame', city: 'Hassan', state: 'Karnataka', pin: '573214', lng: 76.0967, lat: 13.0072 },
  { name: 'Prakash Reddy', email: 'farmer.prakash@example.com', phone: '9845110010', street: 'Silk & Veg Belt, Sidlaghatta', city: 'Chikkaballapura', state: 'Karnataka', pin: '562105', lng: 77.8631, lat: 13.3912 },
  { name: 'Shivakumar Swamy', email: 'farmer.shivakumar@example.com', phone: '9845110011', street: 'Coconut Processing Zone, Tiptur', city: 'Tumakuru', state: 'Karnataka', pin: '572201', lng: 76.4783, lat: 13.2575 },
  { name: 'Jayaramiah Patel', email: 'farmer.jayaram@example.com', phone: '9845110012', street: 'Kaveri Basin Farms, Hunsur', city: 'Mysuru', state: 'Karnataka', pin: '571105', lng: 76.2917, lat: 12.3089 },
];

// ── 2. Buyer Data (Agri-Processors & Wholesalers) ──────────────────────────────
const BUYERS = [
  { name: 'Rajeshwar Rao', company: 'Bengaluru Agri Foods Ltd', email: 'buyer.bengaluru@example.com', phone: '9845210001', street: 'Export Promotion Industrial Zone, Whitefield', city: 'Bengaluru', state: 'Karnataka', pin: '560066', lng: 77.7499, lat: 12.9698 },
  { name: 'Divya Shridhar', company: 'Mysuru Organic Wholesale Mart', email: 'buyer.mysuru@example.com', phone: '9845210002', street: 'Trade Centre, Jayalakshmipuram', city: 'Mysuru', state: 'Karnataka', pin: '570012', lng: 76.6280, lat: 12.3240 },
  { name: 'Chetan Joshi', company: 'Hubballi APMC Bulk Merchants', email: 'buyer.hubballi@example.com', phone: '9845210003', street: 'Amargol APMC Complex', city: 'Hubballi', state: 'Karnataka', pin: '580025', lng: 75.1240, lat: 15.3647 },
  { name: 'Arvind Shenoy', company: 'Coastal Produce & Spices Exports', email: 'buyer.mangaluru@example.com', phone: '9845210004', street: 'Old Port Road, Bunder', city: 'Mangaluru', state: 'Karnataka', pin: '575001', lng: 74.8427, lat: 12.8687 },
];

// ── 3. Logistics Provider Data (Fleet Operators & Transporters) ───────────────
const PROVIDERS = [
  {
    user: { name: 'K. S. Somasekhar', email: 'provider.sahyadri@example.com', phone: '9845310001', city: 'Hassan' },
    company: 'Sahyadri Agri Transport Pvt Ltd',
    type: 'FLEET_OPERATOR',
    regNo: 'KA-HAS-2018-0412',
    gst: '29ABCDE1234F1Z5',
    zones: ['Hassan', 'Mysuru', 'Mandya', 'Bengaluru'],
    street: 'BM Road Industrial Area',
    pin: '573201',
    rating: 4.85,
    trips: 64,
    revenue: 425000,
    vehicle: { make: 'Tata', model: 'LPT 1916', year: 2022, reg: 'KA01AB1001', type: 'TRUCK', weightTons: 16.0, vol: 1200 },
    driver: { name: 'Kumar Gowda', email: 'driver.kumar@example.com', phone: '9845410001', empId: 'DRV-SAH-101', licNo: 'KA0120230001001', licType: 'HMV' }
  },
  {
    user: { name: 'Siddalingaiah Hiremath', email: 'provider.kaveri@example.com', phone: '9845310002', city: 'Mysuru' },
    company: 'Kaveri Express Logistics',
    type: 'FLEET_OPERATOR',
    regNo: 'KA-MYS-2019-1055',
    gst: '29BCDEF2345G1Z6',
    zones: ['Mysuru', 'Mandya', 'Chamarajanagar', 'Bengaluru'],
    street: 'Hebbal Industrial Estate',
    pin: '570016',
    rating: 4.78,
    trips: 52,
    revenue: 380000,
    vehicle: { make: 'Ashok Leyland', model: 'Ecomet 1215', year: 2023, reg: 'KA09CD2002', type: 'TRUCK', weightTons: 12.0, vol: 900 },
    driver: { name: 'Ravi Kumar', email: 'driver.ravi@example.com', phone: '9845410002', empId: 'DRV-KAV-102', licNo: 'KA0920230001002', licType: 'HMV' }
  },
  {
    user: { name: 'Dattatreya Bhat', email: 'provider.malnad@example.com', phone: '9845310003', city: 'Shimoga' },
    company: 'Malnad Rural Carriers',
    type: 'INDEPENDENT_TRUCKER',
    regNo: 'KA-SHM-2020-0089',
    gst: '29CDEFG3456H1Z7',
    zones: ['Shimoga', 'Chikkamagaluru', 'Hassan', 'Udupi'],
    street: 'Sagar Road Freight Terminal',
    pin: '577204',
    rating: 4.65,
    trips: 38,
    revenue: 195000,
    vehicle: { make: 'Mahindra', model: 'Bolero Maxi Truck', year: 2021, reg: 'KA14EF3003', type: 'PICKUP', weightTons: 2.5, vol: 300 },
    driver: { name: 'Manju Poojary', email: 'driver.manju@example.com', phone: '9845410003', empId: 'DRV-MAL-103', licNo: 'KA1420230001003', licType: 'LMV' }
  },
  {
    user: { name: 'Chandrashekar Patil', email: 'provider.deccan@example.com', phone: '9845310004', city: 'Belagavi' },
    company: 'Deccan Freight Lines',
    type: 'FLEET_OPERATOR',
    regNo: 'KA-BEL-2017-0741',
    gst: '29DEFGH4567I1Z8',
    zones: ['Belagavi', 'Dharwad', 'Hubballi', 'Bagalkot'],
    street: 'Auto Nagar Industrial Area',
    pin: '590016',
    rating: 4.90,
    trips: 88,
    revenue: 620000,
    vehicle: { make: 'BharatBenz', model: '1617R', year: 2023, reg: 'KA22GH4004', type: 'TRUCK', weightTons: 16.0, vol: 1300 },
    driver: { name: 'Irappa Badiger', email: 'driver.irappa@example.com', phone: '9845410004', empId: 'DRV-DEC-104', licNo: 'KA2220230001004', licType: 'HMV' }
  },
  {
    user: { name: 'Veeranna Gowda', email: 'provider.channagiri@example.com', phone: '9845310005', city: 'Davanagere' },
    company: 'Channagiri Agro Hauliers',
    type: 'FLEET_OPERATOR',
    regNo: 'KA-DVG-2021-0322',
    gst: '29EFGHI5678J1Z9',
    zones: ['Davanagere', 'Haveri', 'Chitradurga'],
    street: 'Harihar Highway Ring Rd',
    pin: '577004',
    rating: 4.70,
    trips: 41,
    revenue: 290000,
    vehicle: { make: 'Eicher', model: 'Pro 2049', year: 2022, reg: 'KA17IJ5005', type: 'MINI_TRUCK', weightTons: 4.5, vol: 450 },
    driver: { name: 'Maruti Chalawadi', email: 'driver.maruti@example.com', phone: '9845410005', empId: 'DRV-CHA-105', licNo: 'KA1720230001005', licType: 'LMV' }
  },
  {
    user: { name: 'Sharanappa Bellad', email: 'provider.tungabhadra@example.com', phone: '9845310006', city: 'Ballari' },
    company: 'Tungabhadra Cargo Services',
    type: 'FLEET_OPERATOR',
    regNo: 'KA-BAL-2018-0912',
    gst: '29FGHIJ6789K1Z0',
    zones: ['Ballari', 'Koppal', 'Raichur', 'Vijayanagara'],
    street: 'Siruguppa Road Bypass',
    pin: '583101',
    rating: 4.82,
    trips: 59,
    revenue: 410000,
    vehicle: { make: 'Tata', model: '407 Gold SFC', year: 2021, reg: 'KA34KL6006', type: 'MINI_TRUCK', weightTons: 4.0, vol: 400 },
    driver: { name: 'Shivappa Nayak', email: 'driver.shivu@example.com', phone: '9845410006', empId: 'DRV-TUN-106', licNo: 'KA3420230001006', licType: 'LMV' }
  },
  {
    user: { name: 'Munivenkatappa Reddy', email: 'provider.nandi@example.com', phone: '9845310007', city: 'Kolar' },
    company: 'Nandi Hills Agro Logistics',
    type: 'FLEET_OPERATOR',
    regNo: 'KA-KOL-2019-0211',
    gst: '29GHIJK7890L1Z1',
    zones: ['Kolar', 'Chikkaballapura', 'Bengaluru'],
    street: 'Bangarapet Road Logistics Park',
    pin: '563101',
    rating: 4.75,
    trips: 48,
    revenue: 330000,
    vehicle: { make: 'Mahindra', model: 'Bolero City Pickup', year: 2022, reg: 'KA07MN7007', type: 'PICKUP', weightTons: 2.0, vol: 250 },
    driver: { name: 'Anjanappa M', email: 'driver.anji@example.com', phone: '9845410007', empId: 'DRV-NAN-107', licNo: 'KA0720230001007', licType: 'LMV' }
  },
  {
    user: { name: 'Ganesh Prabhu', email: 'provider.ghats@example.com', phone: '9845310008', city: 'Mangaluru' },
    company: 'Western Ghats Agro Transit',
    type: 'INDEPENDENT_TRUCKER',
    regNo: 'KA-MNG-2020-0443',
    gst: '29HIJKL8901M1Z2',
    zones: ['Mangaluru', 'Udupi', 'Karwar', 'Sirsi'],
    street: 'Baikampady Industrial Estate',
    pin: '575011',
    rating: 4.60,
    trips: 29,
    revenue: 215000,
    vehicle: { make: 'Ashok Leyland', model: 'Dost Strong', year: 2023, reg: 'KA20OP8008', type: 'PICKUP', weightTons: 2.5, vol: 280 },
    driver: { name: 'Dinesh Shetty', email: 'driver.dinesh@example.com', phone: '9845410008', empId: 'DRV-WGA-108', licNo: 'KA2020230001008', licType: 'LMV' }
  },
  {
    user: { name: 'B. N. Rangaswamy', email: 'provider.hoysala@example.com', phone: '9845310009', city: 'Tumakuru' },
    company: 'Hoysala Heavy Haulers',
    type: 'FLEET_OPERATOR',
    regNo: 'KA-TUM-2018-0518',
    gst: '29IJKLM9012N1Z3',
    zones: ['Tumakuru', 'Hassan', 'Chitradurga', 'Bengaluru'],
    street: 'Antarasanahalli Industrial Area',
    pin: '572106',
    rating: 4.88,
    trips: 76,
    revenue: 590000,
    vehicle: { make: 'Tata', model: 'Signa 2823.K', year: 2022, reg: 'KA06QR9009', type: 'TRUCK', weightTons: 24.0, vol: 1800 },
    driver: { name: 'Gurumurthy K', email: 'driver.guru@example.com', phone: '9845410009', empId: 'DRV-HOY-109', licNo: 'KA0620230001009', licType: 'HMV' }
  },
  {
    user: { name: 'Appasaheb Desai', email: 'provider.kittur@example.com', phone: '9845310010', city: 'Belagavi' },
    company: 'Kittur Rani Roadways',
    type: 'FLEET_OPERATOR',
    regNo: 'KA-KTR-2019-0632',
    gst: '29JKLMN0123O1Z4',
    zones: ['Belagavi', 'Bagalkot', 'Vijayapura'],
    street: 'Pune-Bengaluru Highway NH4',
    pin: '591115',
    rating: 4.80,
    trips: 55,
    revenue: 375000,
    vehicle: { make: 'Eicher', model: 'Pro 3015', year: 2023, reg: 'KA23ST1010', type: 'TRUCK', weightTons: 10.5, vol: 800 },
    driver: { name: 'Yallappa Talawar', email: 'driver.yallappa@example.com', phone: '9845410010', empId: 'DRV-KIT-110', licNo: 'KA2320230001010', licType: 'HMV' }
  },
  {
    user: { name: 'Mahantesh Katti', email: 'provider.krishna@example.com', phone: '9845310011', city: 'Vijayapura' },
    company: 'Krishna Basin Transport',
    type: 'FLEET_OPERATOR',
    regNo: 'KA-VIJ-2020-0819',
    gst: '29KLMNO1234P1Z5',
    zones: ['Vijayapura', 'Kalaburagi', 'Bagalkot'],
    street: 'Solapur Road Bypass',
    pin: '586103',
    rating: 4.72,
    trips: 44,
    revenue: 310000,
    vehicle: { make: 'Tata', model: 'Ultra T.7', year: 2022, reg: 'KA28UV2020', type: 'MINI_TRUCK', weightTons: 5.5, vol: 500 },
    driver: { name: 'Sangappa Hugar', email: 'driver.sangappa@example.com', phone: '9845410011', empId: 'DRV-KRI-111', licNo: 'KA2820230001011', licType: 'LMV' }
  },
  {
    user: { name: 'Nagaraj Hegde', email: 'provider.sharavathi@example.com', phone: '9845310012', city: 'Karwar' },
    company: 'Sharavathi Express Carriers',
    type: 'INDEPENDENT_TRUCKER',
    regNo: 'KA-KAR-2021-0177',
    gst: '29LMNOP2345Q1Z6',
    zones: ['Uttara Kannada', 'Shimoga', 'Udupi'],
    street: 'Hubballi Road Transport Nagar',
    pin: '581301',
    rating: 4.68,
    trips: 34,
    revenue: 220000,
    vehicle: { make: 'Mahindra', model: 'Furio 7', year: 2023, reg: 'KA30WX3030', type: 'MINI_TRUCK', weightTons: 6.0, vol: 550 },
    driver: { name: 'Shankar Naik', email: 'driver.shankar@example.com', phone: '9845410012', empId: 'DRV-SHA-112', licNo: 'KA3020230001012', licType: 'LMV' }
  },
];

// ── 4. Agent Demographic Data (Karnataka APMC Commission Agents) ──────────────
const AGENTS = [
  { name: 'Harish Reddy', agency: 'Kolar APMC Commission Agency', email: 'agent.kolar@example.com', phone: '9845510001', city: 'Kolar', pin: '563101' },
  { name: 'Raghavendra Prasad', agency: 'Raitha Bandhu Mandya Federation', email: 'agent.mandya@example.com', phone: '9845510002', city: 'Mandya', pin: '571401' },
  { name: 'Sandeep Deshpande', agency: 'Belagavi Vegetable Aggregators', email: 'agent.belagavi@example.com', phone: '9845510003', city: 'Belagavi', pin: '590001' },
  { name: 'Vinod Shirahatti', agency: 'Davanagere Grain Syndicate', email: 'agent.davanagere@example.com', phone: '9845510004', city: 'Davanagere', pin: '577001' },
  { name: 'Sridhar Bhat', agency: 'Malnad Agro Brokerage', email: 'agent.shimoga@example.com', phone: '9845510005', city: 'Shimoga', pin: '577201' },
  { name: 'K. B. Jagadish', agency: 'Hassan Potato & Spices Broker', email: 'agent.hassan@example.com', phone: '9845510006', city: 'Hassan', pin: '573201' },
  { name: 'Basalingappa Patil', agency: 'Bagalkot Onion Traders Forum', email: 'agent.bagalkot@example.com', phone: '9845510007', city: 'Bagalkot', pin: '587101' },
  { name: 'Narayana Murthy', agency: 'Tumkur Copra & Oilseed Agent', email: 'agent.tumakuru@example.com', phone: '9845510008', city: 'Tumakuru', pin: '572101' },
  { name: 'Krishna Murthy', agency: 'Kaveri APMC Aggregator Services', email: 'agent.mysuru@example.com', phone: '9845510009', city: 'Mysuru', pin: '570001' },
  { name: 'Shrishail Awati', agency: 'Vijayapura Horticulture Agents', email: 'agent.vijayapura@example.com', phone: '9845510010', city: 'Vijayapura', pin: '586101' },
  { name: 'Veerabhadrappa Goud', agency: 'Raichur Cotton & Paddy Broker', email: 'agent.raichur@example.com', phone: '9845510011', city: 'Raichur', pin: '584101' },
  { name: 'Ningappa Byadgi', agency: 'Byadgi Chilli Merchants Commission', email: 'agent.haveri@example.com', phone: '9845510012', city: 'Haveri', pin: '581106' },
];

// Run with --farmer-listings to add only the one-tap Farmer's inventory.
async function seedFarmerListings(client) {
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(hashtext('agrimove-farmer-listings'))");
  const farmer = await client.query(`
    SELECT id FROM users WHERE email='farmer@agrimove.example' AND phone='9000000002'
      AND role='FARMER' AND status='ACTIVE' AND NOT is_deleted`);
  if (farmer.rowCount !== 1) throw Error('Expected one active demo farmer');
  await client.query(`
    INSERT INTO crops (name, category, perishability_level, shelf_life_hours, description)
    SELECT 'Ragi', 'GRAIN', 'LOW', 4320, 'Finger millet'
    WHERE NOT EXISTS (SELECT 1 FROM crops WHERE lower(name)='ragi')`);
  // Crop, kg, INR/kg, harvest date, pickup, latitude, longitude, variety.
  const lots = [
    ['Rice (Paddy)',2000,25,'2026-12-10','Mandya, Karnataka',12.5223,76.8975,'Sona Masuri'],
    ['Wheat',1500,30,'2026-03-16','Dharwad, Karnataka',15.4589,75.0078,'DWR 162, dry stored'],
    ['Maize',1800,24,'2026-11-24','Davanagere, Karnataka',14.4644,75.9218,'DHM 117'],
    ['Tomato',500,28,'2026-12-18','Kolar, Karnataka',13.1367,78.1292,'Arka Rakshak'],
    ['Onion',800,32,'2026-12-08','Gadag, Karnataka',15.431,75.6355,'Bellary Red'],
    ['Potato',1000,25,'2026-12-14','Hassan, Karnataka',13.0033,76.1004,'Kufri Jyoti'],
    ['Sugarcane',5000,3.50,'2026-12-18','Maddur, Mandya, Karnataka',12.5847,77.044,'Co 86032'],
    ['Banana',600,35,'2026-12-17','Nanjangud, Mysuru, Karnataka',12.12,76.68,'Rasabale'],
    ['Cotton',1200,75,'2026-12-12','Raichur, Karnataka',16.212,77.3439,'Long staple kapas'],
    ['Ragi',900,45,'2026-12-05','Tumakuru, Karnataka',13.3379,77.1173,'GPU 28'],
  ];
  let inserted = 0;
  for (const [index, lot] of lots.entries()) {
    const id = 'a671d026-1218-4000-8000-00000000000' + index;
    const result = await client.query(`
      INSERT INTO farmer_crop_listings
        (id,farmer_id,crop_id,crop_type,quantity_kg,unit,asking_price_per_kg,harvest_date,
         location,pickup_lat,pickup_lng,description,status)
      SELECT $1::uuid,$2::uuid,c.id,$3::text,$4::numeric,'kg',$5,$6,$7,$8,$9,$10,'AVAILABLE'
      FROM crops c WHERE c.name=CASE WHEN $3='Maize' THEN 'Maize (Corn)' ELSE $3 END
        AND c.is_active AND NOT EXISTS (
          SELECT 1 FROM farmer_crop_listings WHERE farmer_id=$2 AND crop_type=$3
            AND quantity_kg=$4 AND asking_price_per_kg=$5 AND status='AVAILABLE')
      ON CONFLICT (id) DO NOTHING`, [id, farmer.rows[0].id, ...lot]);
    inserted += result.rowCount;
    const check = await client.query(`
      SELECT id FROM farmer_crop_listings WHERE farmer_id=$1 AND crop_type=$2
        AND quantity_kg=$3 AND asking_price_per_kg=$4 AND status='AVAILABLE' AND unit='kg'`,
      [farmer.rows[0].id, ...lot.slice(0,3)]);
    if (check.rowCount !== 1) throw Error('Check existing listing for ' + lot[0]);
  }
  await client.query('COMMIT');
  console.log('Verified 10 available listings, inserted ' + inserted);
}

async function seedDemoData() {
  console.log('=================================================================');
  console.log('       AgriMove AI — Complete Demo Stakeholder Seeding           ');
  console.log('=================================================================\n');

  if (process.env.NODE_ENV === 'production') {
    throw new Error('ABORT: Cannot run demo seeding in production (NODE_ENV=production)');
  }

  const client = await pgPool.connect();
  const seededRoster = [];

  try {
    // 0. Verify local DB & Admin
    const info = await client.query('SELECT current_database(), current_user, inet_server_addr(), inet_server_port()');
    console.log(`[Target DB] ${info.rows[0].current_database} on ${info.rows[0].inet_server_addr || 'localhost'}:${info.rows[0].inet_server_port}`);

    if (process.argv.includes('--farmer-listings')) {
      if (info.rows[0].current_database !== 'agrimove' ||
          !['127.0.0.1', '::1'].includes(info.rows[0].inet_server_addr)) throw Error('Local agrimove only');
      await seedFarmerListings(client);
      return;
    }

    const adminCheck = await client.query("SELECT id, email, role FROM users WHERE role = 'ADMIN' LIMIT 1");
    if (adminCheck.rows.length === 0) {
      throw new Error('No administrator account found. Run npm run seed:admin first.');
    }
    console.log(`[Admin Preserved] ${adminCheck.rows[0].email} (${adminCheck.rows[0].id})\n`);

    // Prepare password hash once
    console.log('Generating bcrypt password hash for demo accounts...');
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, SALT_ROUNDS);

    await client.query('BEGIN');

    // Helper: upsert user
    const upsertUser = async ({ name, email, phone, role, street = '', city = '', state = 'Karnataka', pin = '560001', lng = 77.5946, lat = 12.9716 }) => {
      const lowerEmail = email.toLowerCase().trim();
      const existing = await client.query('SELECT id FROM users WHERE LOWER(email) = $1', [lowerEmail]);
      let userId;
      if (existing.rows.length > 0) {
        userId = existing.rows[0].id;
        await client.query(
          `UPDATE users SET
             full_name = $2, phone = $3, password_hash = $4, role = $5,
             status = 'ACTIVE', is_email_verified = TRUE, is_deleted = FALSE,
             address_street = $6, address_city = $7, address_state = $8, address_pin_code = $9,
             address_lng = $10, address_lat = $11, updated_at = NOW()
           WHERE id = $1`,
          [userId, name, phone, passwordHash, role, street, city, state, pin, lng, lat]
        );
      } else {
        const res = await client.query(
          `INSERT INTO users (
             full_name, email, phone, password_hash, role, status, is_email_verified,
             address_street, address_city, address_state, address_pin_code, address_lng, address_lat
           ) VALUES ($1, $2, $3, $4, $5, 'ACTIVE', TRUE, $6, $7, $8, $9, $10, $11)
           RETURNING id`,
          [name, lowerEmail, phone, passwordHash, role, street, city, state, pin, lng, lat]
        );
        userId = res.rows[0].id;
      }
      return userId;
    };

    // ── 1. Seed 12 Farmers ───────────────────────────────────────────────────
    console.log('Seeding 12 Farmers...');
    const farmerIds = [];
    for (const f of FARMERS) {
      const uid = await upsertUser({ ...f, role: 'FARMER' });
      farmerIds.push({ id: uid, ...f });
      seededRoster.push({ role: 'FARMER', name: f.name, email: f.email, phone: f.phone, location: `${f.city}, Karnataka` });
    }
    console.log(`  ✓ 12 Farmers seeded successfully.`);

    // ── 2. Seed 4 Buyers ─────────────────────────────────────────────────────
    console.log('\nSeeding 4 Buyers...');
    const buyerIds = [];
    for (const b of BUYERS) {
      const uid = await upsertUser({ name: `${b.name} (${b.company})`, email: b.email, phone: b.phone, street: b.street, city: b.city, state: b.state, pin: b.pin, lng: b.lng, lat: b.lat, role: 'BUYER' });
      buyerIds.push({ id: uid, ...b });
      seededRoster.push({ role: 'BUYER', name: b.name, email: b.email, phone: b.phone, company: b.company, location: `${b.city}, Karnataka` });
    }
    console.log(`  ✓ 4 Buyers seeded successfully.`);

    // ── 3. Seed 12 Logistics Providers + Drivers + Vehicles ───────────────────
    console.log('\nSeeding 12 Logistics Providers, Fleet & Drivers...');
    const providerIds = [];
    const driverIds = [];
    const vehicleIds = [];

    for (let i = 0; i < PROVIDERS.length; i++) {
      const p = PROVIDERS[i];

      // A. Provider User
      const provUserId = await upsertUser({
        name: p.user.name,
        email: p.user.email,
        phone: p.user.phone,
        street: p.street,
        city: p.user.city,
        pin: p.pin,
        role: 'LOGISTICS_PROVIDER',
      });

      // B. Logistics Provider Profile
      const existLP = await client.query('SELECT id FROM logistics_providers WHERE user_id = $1', [provUserId]);
      let lpId;
      if (existLP.rows.length > 0) {
        lpId = existLP.rows[0].id;
        await client.query(
          `UPDATE logistics_providers SET
             company_name = $2, owner_name = $3, provider_type = $4,
             registration_number = $5, gst_number = $6, contact_email = $7,
             contact_phone = $8, service_zones = $9, verification_status = 'VERIFIED',
             is_active = TRUE, rating_average = $10, total_trips = $11, total_revenue = $12,
             updated_at = NOW()
           WHERE id = $1`,
          [lpId, p.company, p.user.name, p.type, p.regNo, p.gst, p.user.email, p.user.phone, p.zones, p.rating, p.trips, p.revenue]
        );
      } else {
        const insLP = await client.query(
          `INSERT INTO logistics_providers (
             user_id, company_name, owner_name, provider_type, registration_number,
             gst_number, contact_email, contact_phone, service_zones, verification_status,
             is_active, rating_average, total_trips, total_revenue
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'VERIFIED', TRUE, $10, $11, $12)
           RETURNING id`,
          [provUserId, p.company, p.user.name, p.type, p.regNo, p.gst, p.user.email, p.user.phone, p.zones, p.rating, p.trips, p.revenue]
        );
        lpId = insLP.rows[0].id;
      }
      providerIds.push({ id: lpId, userId: provUserId, ...p });
      seededRoster.push({ role: 'LOGISTICS_PROVIDER', name: p.user.name, email: p.user.email, phone: p.user.phone, company: p.company, location: `${p.user.city}, Karnataka`, zones: p.zones.join(', ') });

      // C. Driver User
      const driverUserId = await upsertUser({
        name: p.driver.name,
        email: p.driver.email,
        phone: p.driver.phone,
        city: p.user.city,
        role: 'DRIVER',
      });

      // D. Vehicle
      const existVeh = await client.query('SELECT id FROM vehicles WHERE registration_number = $1', [p.vehicle.reg]);
      let vehId;
      if (existVeh.rows.length > 0) {
        vehId = existVeh.rows[0].id;
        await client.query(
          `UPDATE vehicles SET
             provider_id = $2, vehicle_type = $3, make = $4, model_name = $5,
             year = $6, capacity_weight_tons = $7, capacity_volume_cubic_ft = $8,
             status = 'AVAILABLE', updated_at = NOW()
           WHERE id = $1`,
          [vehId, lpId, p.vehicle.type, p.vehicle.make, p.vehicle.model, p.vehicle.year, p.vehicle.weightTons, p.vehicle.vol]
        );
      } else {
        const insVeh = await client.query(
          `INSERT INTO vehicles (
             provider_id, vehicle_type, make, model_name, year,
             registration_number, capacity_weight_tons, capacity_volume_cubic_ft, status
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'AVAILABLE')
           RETURNING id`,
          [lpId, p.vehicle.type, p.vehicle.make, p.vehicle.model, p.vehicle.year, p.vehicle.reg, p.vehicle.weightTons, p.vehicle.vol]
        );
        vehId = insVeh.rows[0].id;
      }
      vehicleIds.push({ id: vehId, providerId: lpId, ...p.vehicle });

      // E. Driver Profile
      const existDriver = await client.query('SELECT id FROM drivers WHERE user_id = $1', [driverUserId]);
      let drvId;
      if (existDriver.rows.length > 0) {
        drvId = existDriver.rows[0].id;
        await client.query(
          `UPDATE drivers SET
             provider_id = $2, employee_id = $3, license_number = $4,
             license_type = $5, license_expiry = '2028-12-31', assigned_vehicle_id = $6,
             availability = 'AVAILABLE', verification_status = 'VERIFIED',
             current_location_lat = 12.9716, current_location_lng = 77.5946,
             current_location_updated_at = NOW(), total_trips = $7, rating_average = $8,
             updated_at = NOW()
           WHERE id = $1`,
          [drvId, lpId, p.driver.empId, p.driver.licNo, p.driver.licType, vehId, Math.floor(p.trips * 0.8), (p.rating - 0.05).toFixed(2)]
        );
      } else {
        const insDrv = await client.query(
          `INSERT INTO drivers (
             user_id, provider_id, employee_id, license_number, license_type,
             license_expiry, assigned_vehicle_id, availability, verification_status,
             current_location_lat, current_location_lng, current_location_updated_at,
             total_trips, rating_average
           ) VALUES ($1, $2, $3, $4, $5, '2028-12-31', $6, 'AVAILABLE', 'VERIFIED', 12.9716, 77.5946, NOW(), $7, $8)
           RETURNING id`,
          [driverUserId, lpId, p.driver.empId, p.driver.licNo, p.driver.licType, vehId, Math.floor(p.trips * 0.8), (p.rating - 0.05).toFixed(2)]
        );
        drvId = insDrv.rows[0].id;
      }
      driverIds.push({ id: drvId, userId: driverUserId, ...p.driver });

      // Mutual vehicle assignment
      await client.query('UPDATE vehicles SET assigned_driver_id = $1 WHERE id = $2', [drvId, vehId]);

      seededRoster.push({ role: 'DRIVER', name: p.driver.name, email: p.driver.email, phone: p.driver.phone, provider: p.company, vehicle: `${p.vehicle.make} ${p.vehicle.model} (${p.vehicle.reg})` });
    }
    console.log(`  ✓ 12 Logistics Providers, 12 Vehicles, and 12 Drivers seeded.`);

    // ── 4. Seed 12 Agents ─────────────────────────────────�    // ── 5. Seed Coherent Demo Business Records ────────────────────────────────
    console.log('\nSeeding coherent demo business workflows (requests, quotes, trips)...');

    // Retrieve active reference crops
    const cropRows = (await client.query("SELECT id, name, category, perishability_level FROM crops WHERE name IN ('Tomato', 'Wheat', 'Potato', 'Onion', 'Mango')")).rows;
    const cropMap = {};
    for (const c of cropRows) { cropMap[c.name] = c; }

    const tomato = cropMap['Tomato'] || cropRows[0];
    const wheat = cropMap['Wheat'] || cropRows[0];
    const potato = cropMap['Potato'] || cropRows[0];
    const onion = cropMap['Onion'] || cropRows[0];
    const mango = cropMap['Mango'] || cropRows[0];

    const existingDemoReq = await client.query("SELECT id FROM transport_requests WHERE pickup_address = 'Srinivasapur Tomato Farm, Kolar'");
    if (existingDemoReq.rows.length === 0) {
      // Request 1: OPEN (Tomato from Kolar to Bengaluru) — Ready for live quotation demo
      const req1 = await client.query(
        `INSERT INTO transport_requests (
           requester_id, crop_id, crop_name, crop_category, perishability_level,
           quantity_tonnes, pickup_address, pickup_city, pickup_state, pickup_lat, pickup_lng,
           destination_address, destination_city, destination_state, destination_lat, destination_lng,
           requested_pickup_time, delivery_deadline, preferred_vehicle_type, budget_max, status
         ) VALUES ($1, $2, $3, $4, $5, 4.0, 'Srinivasapur Tomato Farm, Kolar', 'Kolar', 'Karnataka', 13.3361, 78.2144, 'K.R. Market Wholesale Yard, Bengaluru', 'Bengaluru', 'Karnataka', 12.9698, 77.7499, NOW() + INTERVAL '1 day', NOW() + INTERVAL '2 days', 'PICKUP', 6500.00, 'OPEN')
         RETURNING id`,
        [farmerIds[3].id, tomato.id, tomato.name, tomato.category, tomato.perishability_level]
      );
      const req1Id = req1.rows[0].id;

      // Add competitive quotation for Request 1 from Nandi Hills Logistics
      await client.query(
        `INSERT INTO quotations (transport_request_id, provider_id, proposed_price, notes, status)
         VALUES ($1, $2, 5900.00, 'Ready with refrigerated pickup vehicle in Kolar zone', 'PENDING')`,
        [req1Id, providerIds[6].id]
      );

      // Request 2: OPEN (Wheat from Belagavi to Hubballi)
      await client.query(
        `INSERT INTO transport_requests (
           requester_id, crop_id, crop_name, crop_category, perishability_level,
           quantity_tonnes, pickup_address, pickup_city, pickup_state, pickup_lat, pickup_lng,
           destination_address, destination_city, destination_state, destination_lat, destination_lng,
           requested_pickup_time, delivery_deadline, preferred_vehicle_type, budget_max, status
         ) VALUES ($1, $2, $3, $4, $5, 10.0, 'Chikkodi Grain Farm, Belagavi', 'Belagavi', 'Karnataka', 16.4253, 74.5885, 'Amargol APMC Grain Mandi, Hubballi', 'Hubballi', 'Karnataka', 15.3647, 75.1240, NOW() + INTERVAL '2 days', NOW() + INTERVAL '4 days', 'TRUCK', 14000.00, 'OPEN')`,
        [farmerIds[1].id, wheat.id, wheat.name, wheat.category, wheat.perishability_level]
      );

      // Request 3: BOOKED (Potatoes from Hassan to Bengaluru) — Sahyadri Logistics
      const req3 = await client.query(
        `INSERT INTO transport_requests (
           requester_id, crop_id, crop_name, crop_category, perishability_level,
           quantity_tonnes, pickup_address, pickup_city, pickup_state, pickup_lat, pickup_lng,
           destination_address, destination_city, destination_state, destination_lat, destination_lng,
           requested_pickup_time, delivery_deadline, preferred_vehicle_type, budget_max, status
         ) VALUES ($1, $2, $3, $4, $5, 6.0, 'Salagame Potato Belt, Hassan', 'Hassan', 'Karnataka', 13.0072, 76.0967, 'Yeshwanthpur APMC Yard, Bengaluru', 'Bengaluru', 'Karnataka', 13.0285, 77.5407, NOW() + INTERVAL '12 hours', NOW() + INTERVAL '24 hours', 'TRUCK', 9500.00, 'BOOKED')
         RETURNING id`,
        [farmerIds[8].id, potato.id, potato.name, potato.category, potato.perishability_level]
      );
      const req3Id = req3.rows[0].id;

      const quote3 = await client.query(
        `INSERT INTO quotations (transport_request_id, provider_id, proposed_price, notes, status)
         VALUES ($1, $2, 9200.00, 'Can load within 2 hours with our 16T Tata Truck', 'ACCEPTED')
         RETURNING id`,
        [req3Id, providerIds[0].id]
      );

      const book3 = await client.query(
        `INSERT INTO bookings (request_id, farmer_id, vehicle_id, provider_id, estimated_cost, agreed_cost, status, confirmed_at)
         VALUES ($1, $2, $3, $4, 9200.00, 9200.00, 'CONFIRMED', NOW())
         RETURNING id`,
        [req3Id, farmerIds[8].id, vehicleIds[0].id, providerIds[0].id]
      );
      await client.query('UPDATE transport_requests SET booking_id = $1 WHERE id = $2', [book3.rows[0].id, req3Id]);

      // Request 4: IN_TRANSIT (Onions from Bagalkot to Davanagere) — Deccan Freight
      const req4 = await client.query(
        `INSERT INTO transport_requests (
           requester_id, crop_id, crop_name, crop_category, perishability_level,
           quantity_tonnes, pickup_address, pickup_city, pickup_state, pickup_lat, pickup_lng,
           destination_address, destination_city, destination_state, destination_lat, destination_lng,
           requested_pickup_time, delivery_deadline, preferred_vehicle_type, budget_max, status
         ) VALUES ($1, $2, $3, $4, $5, 5.0, 'Bilagi Onion Mandi, Bagalkot', 'Bagalkot', 'Karnataka', 16.3477, 75.6200, 'Harihar Road Market, Davanagere', 'Davanagere', 'Karnataka', 14.2464, 75.6441, NOW() - INTERVAL '4 hours', NOW() + INTERVAL '6 hours', 'TRUCK', 8000.00, 'IN_TRANSIT')
         RETURNING id`,
        [farmerIds[4].id, onion.id, onion.name, onion.category, onion.perishability_level]
      );
      const req4Id = req4.rows[0].id;

      const book4 = await client.query(
        `INSERT INTO bookings (request_id, farmer_id, vehicle_id, provider_id, estimated_cost, agreed_cost, status, confirmed_at)
         VALUES ($1, $2, $3, $4, 7800.00, 7800.00, 'CONFIRMED', NOW() - INTERVAL '5 hours')
         RETURNING id`,
        [req4Id, farmerIds[4].id, vehicleIds[3].id, providerIds[3].id]
      );
      const book4Id = book4.rows[0].id;
      await client.query('UPDATE transport_requests SET booking_id = $1 WHERE id = $2', [book4Id, req4Id]);

      const trip4 = await client.query(
        `INSERT INTO trips (booking_id, request_id, vehicle_id, driver_id, provider_id, farmer_id, status, accepted_at, started_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'IN_PROGRESS', NOW() - INTERVAL '4 hours', NOW() - INTERVAL '3 hours')
         RETURNING id`,
        [book4Id, req4Id, vehicleIds[3].id, driverIds[3].id, providerIds[3].id, farmerIds[4].id]
      );
      const trip4Id = trip4.rows[0].id;
      await client.query('UPDATE bookings SET trip_id = $1 WHERE id = $2', [trip4Id, book4Id]);

      // Tracking events for trip 4
      await client.query(
        `INSERT INTO tracking_events (trip_id, booking_id, request_id, farmer_id, provider_id, event_type, location_lat, location_lng, location_address, notes, recorded_by, occurred_at)
         VALUES ($1, $2, $3, $4, $5, 'EN_ROUTE', 16.3477, 75.6200, 'Bilagi Onion Mandi', 'Vehicle en route to pickup point', $6, NOW() - INTERVAL '3 hours')`,
        [trip4Id, book4Id, req4Id, farmerIds[4].id, providerIds[3].id, driverIds[3].userId]
      );
      await client.query(
        `INSERT INTO tracking_events (trip_id, booking_id, request_id, farmer_id, provider_id, event_type, location_lat, location_lng, location_address, notes, recorded_by, occurred_at)
         VALUES ($1, $2, $3, $4, $5, 'PICKED_UP', 16.3477, 75.6200, 'Bilagi Onion Mandi', '5 tons of onion loaded and secured', $6, NOW() - INTERVAL '2 hours')`,
        [trip4Id, book4Id, req4Id, farmerIds[4].id, providerIds[3].id, driverIds[3].userId]
      );

      // Request 5: DELIVERED (Mangoes from Mysuru to Bengaluru) — Kaveri Express
      const req5 = await client.query(
        `INSERT INTO transport_requests (
           requester_id, crop_id, crop_name, crop_category, perishability_level,
           quantity_tonnes, pickup_address, pickup_city, pickup_state, pickup_lat, pickup_lng,
           destination_address, destination_city, destination_state, destination_lat, destination_lng,
           requested_pickup_time, delivery_deadline, preferred_vehicle_type, budget_max, status
         ) VALUES ($1, $2, $3, $4, $5, 3.0, 'Hunsur Mango Orchard, Mysuru', 'Mysuru', 'Karnataka', 12.3089, 76.2917, 'Singena Agrahara Fruit Market, Bengaluru', 'Bengaluru', 'Karnataka', 12.8711, 77.6744, NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 day', 'TRUCK', 7500.00, 'DELIVERED')
         RETURNING id`,
        [farmerIds[11].id, mango.id, mango.name, mango.category, mango.perishability_level]
      );
      const req5Id = req5.rows[0].id;

      const book5 = await client.query(
        `INSERT INTO bookings (request_id, farmer_id, vehicle_id, provider_id, estimated_cost, agreed_cost, status, confirmed_at, completed_at)
         VALUES ($1, $2, $3, $4, 7200.00, 7200.00, 'COMPLETED', NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 day')
         RETURNING id`,
        [req5Id, farmerIds[11].id, vehicleIds[1].id, providerIds[1].id]
      );
      const book5Id = book5.rows[0].id;
      await client.query('UPDATE transport_requests SET booking_id = $1 WHERE id = $2', [book5Id, req5Id]);

      const trip5 = await client.query(
        `INSERT INTO trips (booking_id, request_id, vehicle_id, driver_id, provider_id, farmer_id, status, accepted_at, started_at, delivered_at, delivery_is_confirmed)
         VALUES ($1, $2, $3, $4, $5, $6, 'DELIVERED', NOW() - INTERVAL '2 days', NOW() - INTERVAL '36 hours', NOW() - INTERVAL '24 hours', TRUE)
         RETURNING id`,
        [book5Id, req5Id, vehicleIds[1].id, driverIds[1].id, providerIds[1].id, farmerIds[11].id]
      );
      const trip5Id = trip5.rows[0].id;
      await client.query('UPDATE bookings SET trip_id = $1 WHERE id = $2', [trip5Id, book5Id]);

      // Paid invoice for trip 5
      await client.query(
        `INSERT INTO invoices (
           trip_id, booking_id, request_id, farmer_id, provider_id, invoice_number,
           line_items, subtotal, tax_rate, tax_amount, total_amount, currency, status,
           issued_at, paid_at
         ) VALUES ($1, $2, $3, $4, $5, 'INV-202610-001089',
                   '[{"description": "Agricultural produce transport (3.0T Mango)", "quantity": 3, "unitPrice": 2400, "total": 7200}]',
                   7200.00, 5.0, 360.00, 7560.00, 'INR', 'PAID', NOW() - INTERVAL '24 hours', NOW() - INTERVAL '12 hours')`,
        [trip5Id, book5Id, req5Id, farmerIds[11].id, providerIds[1].id]
      );

      console.log('  ✓ 5 Lifecycle demo requests, quotations, bookings, trips, and invoices created.');
    } else {
      console.log('  ✓ Demo business records already exist; skipping duplicate creation.');
    }

    await client.query('COMMIT');
    console.log('\n✓ Seeding transaction successfully COMMITTED.');

    // ── 6. Write Demo Credentials Files ──────────────────────────────────────
    const credsFile = path.resolve(__dirname, '../demo_credentials.json');
    const mdFile = path.resolve(__dirname, '../DEMO_ACCOUNTS.md');

    const credsData = {
      description: 'AgriMove AI Demo Stakeholder Credentials',
      generatedAt: new Date().toISOString(),
      demoPassword: DEMO_PASSWORD,
      adminEmail: adminCheck.rows[0].email,
      totalDemoUsers: seededRoster.length,
      roster: seededRoster,
    };
    fs.writeFileSync(credsFile, JSON.stringify(credsData, null, 2), 'utf-8');

    // Create readable Markdown cheat-sheet
    let mdContent = `# AgriMove AI — Demo Stakeholder Accounts Cheat Sheet\n\n`;
    mdContent += `> **Demo Password for all seeded accounts**: \`${DEMO_PASSWORD}\`\n`;
    mdContent += `> **Administrator**: Email configured in \`.env\` | Role: \`ADMIN\`\n\n`;

    mdContent += `## 1. Farmers (12 Accounts)\n\n| Name | Email | Phone | Location |\n|---|---|---|---|\n`;
    for (const f of seededRoster.filter(r => r.role === 'FARMER')) {
      mdContent += `| ${f.name} | \`${f.email}\` | \`${f.phone}\` | ${f.location} |\n`;
    }

    mdContent += `\n## 2. Buyers (4 Accounts)\n\n| Name / Company | Email | Phone | Location |\n|---|---|---|---|\n`;
    for (const b of seededRoster.filter(r => r.role === 'BUYER')) {
      mdContent += `| ${b.name} | \`${b.email}\` | \`${b.phone}\` | ${b.location} |\n`;
    }

    mdContent += `\n## 3. Logistics Providers (12 Accounts)\n\n| Company | Owner Email | Phone | Fleet Details |\n|---|---|---|---|\n`;
    for (const p of seededRoster.filter(r => r.role === 'LOGISTICS_PROVIDER')) {
      mdContent += `| ${p.company} | \`${p.email}\` | \`${p.phone}\` | Zones: ${p.zones} |\n`;
    }

    mdContent += `\n## 4. Drivers (12 Accounts)\n\n| Driver Name | Login Email | Phone | Provider / Vehicle |\n|---|---|---|---|\n`;
    for (const d of seededRoster.filter(r => r.role === 'DRIVER')) {
      mdContent += `| ${d.name} | \`${d.email}\` | \`${d.phone}\` | ${d.provider} — ${d.vehicle} |\n`;
    }

    mdContent += `\n## 5. Agents / Aggregators (12 Accounts)\n\n| Agent Name / Agency | Email | Phone | APMC Location |\n|---|---|---|---|\n`;
    for (const a of seededRoster.filter(r => r.role === 'AGENT')) {
      mdContent += `| ${a.name} | \`${a.email}\` | \`${a.phone}\` | ${a.location} |\n`;
    }

    mdContent += `\n## 6. Pre-Configured Demo Workflows\n\n`;
    mdContent += `- **Open Request (Live Quote Demo)**: \`farmer.suresh@example.com\` has an OPEN request for 4.0T Tomatoes from Kolar to Bengaluru with 1 pending quotation from \`provider.nandi@example.com\`.\n`;
    mdContent += `- **Confirmed Booking**: \`farmer.venkatesh@example.com\` has a BOOKED request for 6.0T Potatoes with \`provider.sahyadri@example.com\`.\n`;
    mdContent += `- **In-Transit Live Trip**: \`farmer.ningappa@example.com\` has an active IN_PROGRESS trip driven by \`driver.irappa@example.com\` for \`provider.deccan@example.com\` with GPS tracking events.\n`;
    mdContent += `- **Delivered & Paid**: \`farmer.jayaram@example.com\` has a completed trip with invoice paid to \`provider.kaveri@example.com\`.\n`;

    fs.writeFileSync(mdFile, mdContent, 'utf-8');
    console.log(`\n✓ Generated credential reference sheets:`);
    console.log(`  - JSON: ${credsFile}`);
    console.log(`  - Markdown: ${mdFile}`);

    // Summary counts
    const counts = await client.query(`
      SELECT role, count(*)::int as count FROM users GROUP BY role ORDER BY role
    `);
    console.log('\n=== User Counts by Role in Database ===');
    for (const row of counts.rows) {
      console.log(`  - ${row.role.padEnd(20)}: ${row.count}`);
    }

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('\n✗ Seeding failed and was ROLLED BACK:', err.message);
    throw err;
  } finally {
    client.release();
    await pgPool.end();
  }
}

seedDemoData().catch(() => process.exit(1));

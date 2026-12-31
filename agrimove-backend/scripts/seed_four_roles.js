'use strict';
require('dotenv').config();
const { pgPool } = require('../src/config/postgres');
const bcrypt = require('bcryptjs');

async function seed() {
  const db = await pgPool.connect();
  try {
    const { rows: [target] } = await db.query('SELECT current_database() AS name, host(inet_server_addr()) AS host');
    const jestFixture = process.env.NODE_ENV === 'test' && process.env.JEST_WORKER_ID &&
      target.name === process.env.TEST_PG_DATABASE && target.name.includes('test');
    if (!jestFixture && (process.env.NODE_ENV === 'production' || !['127.0.0.1','::1'].includes(target.host)
        || !/^agrimove_(demo|four_test_[0-9]+)$/.test(target.name)))
      throw Error('Use an isolated local agrimove_demo database.');
    await db.query('BEGIN');
    await db.query("SELECT pg_advisory_xact_lock(hashtext('four-role-demo'))");
    const ids = [];
    const roles = ['ADMIN','FARMER','AGENT','DRIVER','DRIVER'];
    const names = ['System Admin','Ravi Gowda','Priya Sharma','Suresh Kumar','Kiran Patel'];
    const phones = ['9000000001','9000000002','9000000003','9000000004','9000000006'];
    for (const [i, role] of roles.entries()) {
      const email = (i === 4 ? 'relief' : role.toLowerCase()) + '@agrimove.example';
      const {rows:[user]} = await db.query('SELECT id,role,email FROM users WHERE phone=$1',[phones[i]]);
      if (user && (user.role !== role || user.email !== email)) throw Error('Phone already in use');
      ids.push(user?.id || (await db.query(`INSERT INTO users
        (full_name,email,phone,password_hash,role,status,is_email_verified,is_phone_verified)
        VALUES ($1,$2,$3,$4,$5,'ACTIVE',true,true) RETURNING id`,
        [names[i],email,phones[i],await bcrypt.hash('Password123!',12),role])).rows[0].id);
    }
    const {rows:[existing]} = await db.query('SELECT id FROM logistics_providers WHERE user_id=$1',[ids[2]]);
    if (!existing) {
      const {rows:[provider]} = await db.query(`INSERT INTO logistics_providers
        (user_id,provider_type,company_name,owner_name,contact_email,contact_phone,verification_status,is_active)
        VALUES($1,'FLEET_OPERATOR','Kolar Fresh Freight','Priya Sharma','agent@agrimove.example','9000000003','VERIFIED',true)
        RETURNING id`,[ids[2]]);
      for (const i of [3,4]) {
        const {rows:[driver]} = await db.query(`INSERT INTO drivers
          (user_id,provider_id,license_number,license_type,license_expiry,verification_status)
          VALUES ($1,$2,$3,'HMV',current_date+730,'VERIFIED') RETURNING id`,
          [ids[i],provider.id,'KA012020123456'+i]);
        const {rows:[vehicle]} = await db.query(`INSERT INTO vehicles
          (provider_id,vehicle_type,make,model_name,year,registration_number,capacity_weight_tons,status,assigned_driver_id)
          VALUES ($1,'TRUCK','Tata','407',2024,$2,3,'AVAILABLE',$3) RETURNING id`,
          [provider.id,'KA07AB123'+i,driver.id]);
        await db.query('UPDATE drivers SET assigned_vehicle_id=$1 WHERE id=$2',[vehicle.id,driver.id]);
      }
    }
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally { db.release(); }
}
module.exports = seed;
if (require.main === module) seed().catch(e => { console.error(e.message); process.exitCode=1; }).finally(()=>pgPool.end());

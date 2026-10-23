'use strict';
require('dotenv').config();
const { pgPool } = require('../src/config/postgres');

async function check() {
  const { rows } = await pgPool.query(
    `SELECT indexname, indexdef FROM pg_indexes WHERE tablename = $1 ORDER BY indexname`,
    ['drivers']
  );
  console.log('=== drivers indexes ===');
  rows.forEach(r => console.log(r.indexname + ': ' + r.indexdef));

  // Check if a driver profile already exists for dr5dstatic@v.test
  const { rows: userRows } = await pgPool.query(
    `SELECT u.id, u.email, d.id as driver_id, d.license_number, d.provider_id
     FROM users u LEFT JOIN drivers d ON d.user_id = u.id AND d.is_deleted = FALSE
     WHERE u.email = $1`,
    ['dr5dstatic@v.test']
  );
  console.log('\n=== driver user lookup ===');
  console.log(JSON.stringify(userRows, null, 2));

  await pgPool.end();
}
check().catch(e => { console.error(e.message); process.exit(1); });

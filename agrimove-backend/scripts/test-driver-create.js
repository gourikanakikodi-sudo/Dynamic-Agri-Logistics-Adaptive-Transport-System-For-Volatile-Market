'use strict';
require('dotenv').config();
const http = require('http');

function apiReq(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const opts = {
      hostname: 'localhost', port: 5000,
      path: `/api/v1${path}`, method,
      headers: {
        'Content-Type': 'application/json',
        ...(data  ? { 'Content-Length': Buffer.byteLength(data) } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    };
    const r = http.request(opts, (res) => {
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

async function main() {
  // Login as LP
  const loginRes = await apiReq('POST', '/auth/login', { email: 'lp5dstatic@v.test', password: 'TestPass5D1' });
  if (loginRes.status !== 200) { console.error('LP login failed:', loginRes.body?.message); process.exit(1); }
  const lpToken = loginRes.body.data.accessToken;
  console.log('LP logged in');

  // Get driver user ID
  const driverLoginRes = await apiReq('POST', '/auth/login', { email: 'dr5dstatic@v.test', password: 'TestPass5D1' });
  if (driverLoginRes.status !== 200) { console.error('Driver login failed:', driverLoginRes.body?.message); process.exit(1); }
  const driverToken = driverLoginRes.body.data.accessToken;
  const meRes = await apiReq('GET', '/auth/me', null, driverToken);
  const driverUserId = meRes.body?.data?.user?._id;
  console.log('Driver user ID:', driverUserId);

  // Create driver profile
  const ts = Date.now();
  const licNum = `MH${String(ts).slice(-13)}`;
  console.log('License number:', licNum, '(len:', licNum.length + ')');
  const d1 = await apiReq('POST', '/drivers', {
    userId: driverUserId, licenseNumber: licNum,
    licenseType: 'HMV',
    licenseExpiry: new Date(Date.now() + 365*24*3600*1000).toISOString(),
  }, lpToken);
  console.log('Driver create status:', d1.status);
  console.log('Driver create body:', JSON.stringify(d1.body, null, 2));
}

main().catch(e => { console.error(e.message); process.exit(1); });

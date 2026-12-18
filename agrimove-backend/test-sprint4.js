'use strict';

/**
 * AgriMove — Sprint 4 API Test Suite
 * Run with: node test-sprint4.js
 */

const http = require('http');

const BASE = 'http://localhost:5000/api/v1';

let passed = 0;
let failed = 0;
const results = [];

// ─── HTTP helper ──────────────────────────────────────────────────────────────

const request = (method, path, body, headers = {}) =>
  new Promise((resolve, reject) => {
    const url = new URL(`${BASE}${path}`);
    const payload = body ? JSON.stringify(body) : null;

    const opts = {
      hostname: url.hostname,
      port: url.port || 80,
      path: url.pathname + url.search,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(payload
          ? { 'Content-Length': Buffer.byteLength(payload) }
          : {}),
        ...headers,
      },
    };

    const req = http.request(opts, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          resolve({
            status: res.statusCode,
            body: JSON.parse(data),
          });
        } catch {
          resolve({
            status: res.statusCode,
            body: data,
          });
        }
      });
    });

    req.on('error', reject);

    if (payload) {
      req.write(payload);
    }

    req.end();
  });

// ─── Test runner ──────────────────────────────────────────────────────────────

const test = async (name, fn) => {
  try {
    await fn();

    console.log(`  ✅  ${name}`);

    passed++;

    results.push({
      name,
      result: 'PASS',
    });
  } catch (e) {
    console.log(`  ❌  ${name}: ${e.message}`);

    failed++;

    results.push({
      name,
      result: 'FAIL',
      error: e.message,
    });
  }
};

// ─── Assertion helper ─────────────────────────────────────────────────────────

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

// ─── Shared state ──────────────────────────────────────────────────────────────

let farmerToken = '';
let providerToken = '';

let farmerId = '';
let providerId = '';

// ─── Unique test data ─────────────────────────────────────────────────────────

// Every execution gets new email addresses.
const ts = Date.now();

const FARMER_EMAIL = `farmer.${ts}@test.com`;
const PROVIDER_EMAIL = `provider.${ts}@test.com`;
const DRIVER_EMAIL = `driver.${ts}@test.com`;

// IMPORTANT:
// Phone numbers are also generated dynamically so previous test runs
// cannot cause "phone number already exists" errors.

const FARMER_PHONE = `91${String(ts).slice(-8)}`;
const PROVIDER_PHONE = `92${String(ts).slice(-8)}`;
const DRIVER_PHONE = `93${String(ts).slice(-8)}`;

// ─── Test suite ────────────────────────────────────────────────────────────────

const run = async () => {
  console.log('\n==============================');
  console.log('AgriMove Sprint 4 — API Tests');
  console.log('==============================\n');

  // ────────────────────────────────────────────────────────────────────────────
  // 1. Health check
  // ────────────────────────────────────────────────────────────────────────────

  await test('Health check returns 200', async () => {
    const r2 = await new Promise((resolve, reject) => {
      const req = http.get(
        'http://localhost:5000/health',
        (resp) => {
          let data = '';

          resp.on('data', (chunk) => {
            data += chunk;
          });

          resp.on('end', () => {
            try {
              resolve({
                status: resp.statusCode,
                body: JSON.parse(data),
              });
            } catch {
              resolve({
                status: resp.statusCode,
                body: data,
              });
            }
          });
        }
      );

      req.on('error', reject);
    });

    assert(
      r2.status === 200,
      `Expected 200, got ${r2.status}`
    );

    assert(
      r2.body.success === true,
      'success must be true'
    );

    assert(
      r2.body.status === 'healthy',
      'status must be healthy'
    );
  });

  // ────────────────────────────────────────────────────────────────────────────
  // 2. API info
  // ────────────────────────────────────────────────────────────────────────────

  await test('API info lists all Sprint 4 routes', async () => {
    const r = await request('GET', '/');

    assert(
      r.status === 200,
      `Expected 200, got ${r.status}`
    );

    assert(
      r.body.sprints?.sprint4?.users === '/api/v1/users',
      'users route missing'
    );

    assert(
      r.body.sprints?.sprint4?.drivers === '/api/v1/drivers',
      'drivers route missing'
    );

    assert(
      r.body.sprints?.sprint4?.vehicles === '/api/v1/vehicles',
      'vehicles route missing'
    );

    assert(
      r.body.sprints?.sprint4?.logisticsProviders ===
        '/api/v1/logistics-providers',
      'provider route missing'
    );
  });

  // ────────────────────────────────────────────────────────────────────────────
  // 3. Authentication
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /users/me without token returns 401',
    async () => {
      const r = await request('GET', '/users/me');

      assert(
        r.status === 401,
        `Expected 401, got ${r.status}`
      );

      assert(
        r.body.success === false,
        'success must be false'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 4. Unknown route
  // ────────────────────────────────────────────────────────────────────────────

  await test('Unknown route returns 404', async () => {
    const r = await request(
      'GET',
      '/nonexistent-route-xyz'
    );

    assert(
      r.status === 404,
      `Expected 404, got ${r.status}`
    );

    assert(
      r.body.success === false,
      'success must be false'
    );
  });

  // ────────────────────────────────────────────────────────────────────────────
  // 5. Invalid role
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Register with invalid role returns 400',
    async () => {
      const r = await request(
        'POST',
        '/auth/register',
        {
          fullName: 'Test User',
          email: 'x@x.com',
          phone: '9876543210',
          password: 'TestPass1',
          role: 'SUPER_ADMIN',
        }
      );

      assert(
        r.status === 400,
        `Expected 400, got ${r.status}`
      );

      assert(
        Array.isArray(r.body.errors),
        'errors must be array'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 6. Weak password
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Register with weak password returns 400',
    async () => {
      const r = await request(
        'POST',
        '/auth/register',
        {
          fullName: 'Test User',
          email: 'x@x.com',
          phone: '9876543210',
          password: 'weakpassword',
          role: 'FARMER',
        }
      );

      assert(
        r.status === 400,
        `Expected 400, got ${r.status}`
      );

      const pwdErr = r.body.errors?.find(
        (e) => e.field === 'password'
      );

      assert(
        pwdErr,
        'password error must be in errors array'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 7. Register Farmer
  // ────────────────────────────────────────────────────────────────────────────

  await test('Register a Farmer account', async () => {
    const r = await request(
      'POST',
      '/auth/register',
      {
        fullName: 'Ramesh Farmer',
        email: FARMER_EMAIL,
        phone: FARMER_PHONE,
        password: 'FarmerPass1',
        role: 'FARMER',
      }
    );

    assert(
      r.status === 201,
      `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`
    );

    assert(
      r.body.success === true,
      'success must be true'
    );

    assert(
      r.body.data?.user?.role === 'FARMER',
      'role must be FARMER'
    );

    assert(
      r.body.data?.user?.status ===
        'PENDING_VERIFICATION',
      'status must be PENDING_VERIFICATION'
    );

    farmerId = r.body.data?.user?._id;

    assert(
      farmerId,
      'farmerId must be returned'
    );

    assert(
      !JSON.stringify(r.body).includes('"password"'),
      'password must not be in response'
    );

    assert(
      !JSON.stringify(r.body).includes(
        '"refreshTokens"'
      ),
      'refreshTokens must not be in response'
    );
  });

  // ────────────────────────────────────────────────────────────────────────────
  // 8. Register Logistics Provider
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Register a LogisticsProvider account',
    async () => {
      const r = await request(
        'POST',
        '/auth/register',
        {
          fullName: 'Suresh Provider',
          email: PROVIDER_EMAIL,
          phone: PROVIDER_PHONE,
          password: 'ProviderPass1',
          role: 'LOGISTICS_PROVIDER',
        }
      );

      assert(
        r.status === 201,
        `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.user?.role ===
          'LOGISTICS_PROVIDER',
        'role must be LOGISTICS_PROVIDER'
      );

      providerId = r.body.data?.user?._id;

      assert(
        providerId,
        'providerId must be returned'
      );
    }
  );


  // ────────────────────────────────────────────────────────────────────────────
  // 10. Login before verification
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Login before email verification returns 403',
    async () => {
      const r = await request(
        'POST',
        '/auth/login',
        {
          email: FARMER_EMAIL,
          password: 'FarmerPass1',
        }
      );

      assert(
        r.status === 403,
        `Expected 403, got ${r.status}`
      );

      assert(
        r.body.message
          .toLowerCase()
          .includes('verify'),
        'message must mention verification'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 11. Activate farmer directly in DB
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Directly activate farmer via DB for further testing',
    async () => {
      const { pgPool } = require('./src/config/postgres');
      const result = await pgPool.query(
        "UPDATE users SET is_email_verified = TRUE, status = 'ACTIVE' WHERE email = $1",
        [FARMER_EMAIL]
      );
      assert(
        result.rowCount === 1,
        `Expected 1 modified, got ${result.rowCount}`
      );
    }
  );

  // Duplicate email rejected once user is verified
  await test(
    'Register duplicate email returns 409',
    async () => {
      const r = await request(
        'POST',
        '/auth/register',
        {
          fullName: 'Duplicate',
          email: FARMER_EMAIL,
          phone: `94${String(ts).slice(-8)}`,
          password: 'FarmerPass1',
          role: 'FARMER',
        }
      );

      assert(
        r.status === 409,
        `Expected 409, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 12. Activate provider
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Directly activate provider via DB for further testing',
    async () => {
      const { pgPool } = require('./src/config/postgres');
      const result = await pgPool.query(
        "UPDATE users SET is_email_verified = TRUE, status = 'ACTIVE' WHERE email = $1",
        [PROVIDER_EMAIL]
      );
      assert(
        result.rowCount === 1,
        `Expected 1 modified, got ${result.rowCount}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 13. Login Farmer
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Login as Farmer returns 200 with access token',
    async () => {
      const r = await request(
        'POST',
        '/auth/login',
        {
          email: FARMER_EMAIL,
          password: 'FarmerPass1',
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.accessToken,
        'accessToken must be present'
      );

      assert(
        !r.body.data?.refreshToken,
        'refreshToken must NOT be in body (cookie only)'
      );

      farmerToken =
        r.body.data.accessToken;
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 14. Get own profile
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /users/me returns own profile',
    async () => {
      const r = await request(
        'GET',
        '/users/me',
        null,
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}`
      );

      assert(
        r.body.data?.user?.email ===
          FARMER_EMAIL,
        'wrong email'
      );

      assert(
        !r.body.data?.user?.password,
        'password must not be in response'
      );

      assert(
        !r.body.data?.user?.refreshTokens,
        'refreshTokens must not be in response'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 15. Update profile
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'PATCH /users/me updates fullName',
    async () => {
      const r = await request(
        'PATCH',
        '/users/me',
        {
          fullName:
            'Ramesh Kumar Farmer',
        },
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.user?.fullName ===
          'Ramesh Kumar Farmer',
        'fullName not updated'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 16. Address
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'PATCH /users/me/address updates address',
    async () => {
      const r = await request(
        'PATCH',
        '/users/me/address',
        {
          street: '12 Farm Road',
          city: 'Nashik',
          state: 'Maharashtra',
          pinCode: '422001',
        },
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.user?.address?.city ===
          'Nashik',
        'city not updated'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 17. Notification preferences
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'PATCH /users/me/notification-preferences updates toggles',
    async () => {
      const r = await request(
        'PATCH',
        '/users/me/notification-preferences',
        {
          emailOnStatusChange: false,
        },
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.user
          ?.notificationPreferences
          ?.emailOnStatusChange === false,
        'toggle not updated'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 18. Strict validation
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'PATCH /users/me with unknown field fails Zod strict',
    async () => {
      const r = await request(
        'PATCH',
        '/users/me',
        {
          fullName: 'Test',
          hackerField: 'injection',
        },
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 400,
        `Expected 400 (Zod strict), got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 19. Farmer cannot list users
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /users as FARMER returns 403 (admin only)',
    async () => {
      const r = await request(
        'GET',
        '/users',
        null,
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 403,
        `Expected 403, got ${r.status}`
      );

      assert(
        r.body.success === false,
        'success must be false'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 20. Public user profile
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /users/:id returns public profile',
    async () => {
      const r = await request(
        'GET',
        `/users/${farmerId}`,
        null,
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}`
      );

      assert(
        !r.body.data?.user?.password,
        'password must not be in public view'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 21. Invalid ObjectId
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /users/invalid-id returns 404 (CastError mapped)',
    async () => {
      const r = await request(
        'GET',
        '/users/not-a-valid-id',
        null,
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 404 || r.status === 400,
        `Expected 404 or 400, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 22. Wrong password
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'PATCH /users/me/password with wrong current password returns 400',
    async () => {
      const r = await request(
        'PATCH',
        '/users/me/password',
        {
          currentPassword:
            'WrongPassword9',
          newPassword:
            'NewFarmerPass2',
          confirmPassword:
            'NewFarmerPass2',
        },
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 400,
        `Expected 400, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.message
          .toLowerCase()
          .includes('incorrect'),
        'message must mention incorrect password'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 23. Password confirmation
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'PATCH /users/me/password with mismatched confirm returns 400',
    async () => {
      const r = await request(
        'PATCH',
        '/users/me/password',
        {
          currentPassword:
            'FarmerPass1',
          newPassword:
            'NewFarmerPass2',
          confirmPassword:
            'DifferentPass3',
        },
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 400,
        `Expected 400, got ${r.status}`
      );

      const errors = r.body.errors || [];

      const confirmErr =
        errors.find(
          (e) =>
            e.field === 'confirmPassword'
        );

      assert(
        confirmErr,
        'confirmPassword error must be in errors array'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 24. Login Provider
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Login as LogisticsProvider returns 200',
    async () => {
      const r = await request(
        'POST',
        '/auth/login',
        {
          email: PROVIDER_EMAIL,
          password: 'ProviderPass1',
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.accessToken,
        'provider accessToken must exist'
      );

      providerToken =
        r.body.data.accessToken;
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 25. Farmer cannot create provider
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'POST /logistics-providers as FARMER returns 403',
    async () => {
      const r = await request(
        'POST',
        '/logistics-providers',
        {
          providerType:
            'FLEET_OPERATOR',
          companyName: 'Test',
          ownerName: 'Test',
          contactEmail: 'p@p.com',
          contactPhone: '9876543210',
          serviceZones: ['Pune'],
        },
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 403,
        `Expected 403, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 26. Create provider profile
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'POST /logistics-providers creates provider profile',
    async () => {
      const r = await request(
        'POST',
        '/logistics-providers',
        {
          providerType:
            'FLEET_OPERATOR',
          companyName:
            'Suresh Transport Co.',
          ownerName:
            'Suresh Bhosale',
          contactEmail:
            PROVIDER_EMAIL,
          contactPhone:
            '9876543210',
          serviceZones:
            ['Pune', 'Nashik'],
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 201,
        `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.provider
          ?.verificationStatus === 'PENDING',
        'must start as PENDING'
      );

      assert(
        r.body.data?.provider
          ?.isActive === false,
        'must be inactive until verified'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 27. Get provider profile
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /logistics-providers/me returns own profile',
    async () => {
      const r = await request(
        'GET',
        '/logistics-providers/me',
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.provider
          ?.companyName ===
          'Suresh Transport Co.',
        'wrong company name'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 28. Duplicate provider
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'POST /logistics-providers duplicate returns 409',
    async () => {
      const r = await request(
        'POST',
        '/logistics-providers',
        {
          providerType:
            'FLEET_OPERATOR',
          companyName:
            'Another Company',
          ownerName:
            'Another Owner',
          contactEmail:
            PROVIDER_EMAIL,
          contactPhone:
            '9876543210',
          serviceZones:
            ['Mumbai'],
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 409,
        `Expected 409, got ${r.status}: ${JSON.stringify(r.body)}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 29. Provider list
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /logistics-providers returns paginated list',
    async () => {
      const r = await request(
        'GET',
        '/logistics-providers',
        null,
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}`
      );

      assert(
        r.body.data?.pagination,
        'pagination must be present'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 30. Driver creation before verification
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'POST /drivers with unverified provider returns 403',
    async () => {
      const r = await request(
        'POST',
        '/drivers',
        {
          userId: farmerId,
          licenseNumber:
            'MH0120000001234',
          licenseType: 'HMV',
          licenseExpiry:
            '2029-01-01',
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 403,
        `Expected 403, got ${r.status}: ${JSON.stringify(r.body)}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 31. Vehicle creation before verification
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'POST /vehicles with unverified provider returns 403',
    async () => {
      const r = await request(
        'POST',
        '/vehicles',
        {
          vehicleType: 'TRUCK',
          make: 'Tata',
          model: 'LPT',
          year: 2020,
          registrationNumber:
            `MH12AB${String(ts).slice(-4)}`,
          capacity: {
            weightTons: 10,
          },
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 403,
        `Expected 403, got ${r.status}: ${JSON.stringify(r.body)}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 32. Farmer cannot view available vehicles
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /vehicles/available as FARMER returns 403',
    async () => {
      const r = await request(
        'GET',
        '/vehicles/available',
        null,
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 403,
        `Expected 403, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 33. Farmer cannot view provider drivers
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /providers/me/drivers as FARMER returns 403',
    async () => {
      const r = await request(
        'GET',
        '/providers/me/drivers',
        null,
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 403,
        `Expected 403, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 34. Verify provider
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Verify provider in DB to enable driver/vehicle tests',
    async () => {
      const { pgPool } = require('./src/config/postgres');
      const result = await pgPool.query(
        "UPDATE logistics_providers SET verification_status = 'VERIFIED', is_active = TRUE WHERE contact_email = $1",
        [PROVIDER_EMAIL]
      );
      assert(
        result.rowCount === 1,
        `Provider not found/updated: rowCount=${result.rowCount}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 35. Create vehicle
  // ────────────────────────────────────────────────────────────────────────────

  let vehicleId = '';

  await test(
    'POST /vehicles creates vehicle',
    async () => {
      const r = await request(
        'POST',
        '/vehicles',
        {
          vehicleType: 'TRUCK',
          make: 'Tata',
          model: 'LPT 1916',
          year: 2021,
          registrationNumber:
            `MH12AB${String(ts).slice(-4)}`,
          capacity: {
            weightTons: 16,
            volumeCubicFt: 1200,
          },
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 201,
        `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.vehicle?.status ===
          'AVAILABLE',
        'vehicle must start AVAILABLE'
      );

      vehicleId =
        r.body.data?.vehicle?._id;

      assert(
        vehicleId,
        'vehicleId must be returned'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 36. Get vehicle
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /vehicles/:id returns vehicle',
    async () => {
      const r = await request(
        'GET',
        `/vehicles/${vehicleId}`,
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}`
      );

      assert(
        r.body.data?.vehicle?._id ===
          vehicleId,
        'wrong vehicle returned'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 37. Duplicate registration
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'POST /vehicles with duplicate registration returns 409',
    async () => {
      const r = await request(
        'POST',
        '/vehicles',
        {
          vehicleType: 'MINI_TRUCK',
          make: 'Mahindra',
          model: 'Bolero',
          year: 2020,
          registrationNumber:
            `MH12AB${String(ts).slice(-4)}`,
          capacity: {
            weightTons: 5,
          },
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 409,
        `Expected 409, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 38. Update vehicle
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'PATCH /vehicles/:id updates vehicle',
    async () => {
      const r = await request(
        'PATCH',
        `/vehicles/${vehicleId}`,
        {
          model: 'LPT 2516',
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.vehicle?.model ===
          'LPT 2516',
        'model not updated'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 39. Invalid vehicle status
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Invalid vehicle status transition returns 422',
    async () => {
      const r = await request(
        'PATCH',
        `/vehicles/${vehicleId}/status`,
        {
          status: 'IN_SERVICE',
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 422,
        `Expected 422, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.message
          .toLowerCase()
          .includes('transition'),
        'message must mention transition'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 40. AVAILABLE → MAINTENANCE
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Valid vehicle status transition AVAILABLE → MAINTENANCE returns 200',
    async () => {
      const r = await request(
        'PATCH',
        `/vehicles/${vehicleId}/status`,
        {
          status: 'MAINTENANCE',
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.vehicle?.status ===
          'MAINTENANCE',
        'status not updated'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 41. MAINTENANCE → AVAILABLE
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Reset vehicle MAINTENANCE → AVAILABLE',
    async () => {
      const r = await request(
        'PATCH',
        `/vehicles/${vehicleId}/status`,
        {
          status: 'AVAILABLE',
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 42. Register Driver
  // ────────────────────────────────────────────────────────────────────────────

  let driverUserId = '';
  let driverId = '';

  await test(
    'Register a DRIVER user account',
    async () => {
      const r = await request(
        'POST',
        '/auth/register',
        {
          fullName: 'Ravi Driver',
          email: DRIVER_EMAIL,
          phone: DRIVER_PHONE,
          password: 'DriverPass1',
          role: 'DRIVER',
        }
      );

      assert(
        r.status === 201,
        `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      driverUserId =
        r.body.data?.user?._id;

      assert(
        driverUserId,
        'driverUserId must be returned'
      );

      // Activate driver for further testing.
      const { pgPool } = require('./src/config/postgres');
      const result = await pgPool.query(
        "UPDATE users SET is_email_verified = TRUE, status = 'ACTIVE' WHERE email = $1",
        [DRIVER_EMAIL]
      );
      assert(
        result.rowCount === 1,
        `Expected driver activation, got rowCount=${result.rowCount}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 43. Create Driver
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'POST /drivers creates driver',
    async () => {
      const r = await request(
        'POST',
        '/drivers',
        {
          userId: driverUserId,
          licenseNumber:
            'MH0120000001234',
          licenseType: 'HMV',
          licenseExpiry:
            '2029-06-30',
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 201,
        `Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      driverId =
        r.body.data?.driver?._id;

      assert(
        driverId,
        'driverId must be returned'
      );

      assert(
        r.body.data?.driver
          ?.availability ===
          'AVAILABLE',
        'driver must start AVAILABLE'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 44. Duplicate driver
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'POST /drivers with same userId returns 409',
    async () => {
      const r = await request(
        'POST',
        '/drivers',
        {
          userId: driverUserId,
          licenseNumber:
            'KA0120000005678',
          licenseType: 'LMV',
          licenseExpiry:
            '2028-01-01',
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 409,
        `Expected 409, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 45. Get driver
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /drivers/:id returns driver',
    async () => {
      const r = await request(
        'GET',
        `/drivers/${driverId}`,
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}`
      );

      assert(
        r.body.data?.driver?._id ===
          driverId,
        'wrong driver returned'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 46. Driver availability
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'PATCH /drivers/:id/availability updates availability',
    async () => {
      const r = await request(
        'PATCH',
        `/drivers/${driverId}/availability`,
        {
          availability: 'OFF_DUTY',
        },
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.driver
          ?.availability ===
          'OFF_DUTY',
        'availability not updated'
      );
    }
  );

  // Set driver back to AVAILABLE.
  await request(
    'PATCH',
    `/drivers/${driverId}/availability`,
    {
      availability: 'AVAILABLE',
    },
    {
      Authorization:
        `Bearer ${providerToken}`,
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 47. Assign driver
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'POST /vehicles/:vehicleId/assign-driver/:driverId assigns correctly',
    async () => {
      const r = await request(
        'POST',
        `/vehicles/${vehicleId}/assign-driver/${driverId}`,
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.vehicle?.status ===
          'ASSIGNED',
        'vehicle must be ASSIGNED'
      );

      const assigned = r.body.data?.vehicle?.assignedDriverId;
      const assignedId = typeof assigned === 'object' ? (assigned?.id || assigned?._id) : assigned;
      assert(
        String(assignedId) === String(driverId),
        `assignedDriverId mismatch: expected ${driverId}, got ${JSON.stringify(assigned)}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 48. Duplicate assignment
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Assigning to already-assigned vehicle returns 422',
    async () => {
      const r = await request(
        'POST',
        `/vehicles/${vehicleId}/assign-driver/${driverId}`,
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        [409, 422].includes(r.status),
        `Expected 409 or 422, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.success === false,
        'success must be false'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 49. Unassign driver
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'DELETE /vehicles/:vehicleId/assign-driver unassigns correctly',
    async () => {
      const r = await request(
        'DELETE',
        `/vehicles/${vehicleId}/assign-driver`,
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        r.body.data?.vehicle?.status ===
          'AVAILABLE',
        'vehicle must be AVAILABLE after unassign'
      );

      assert(
        r.body.data?.vehicle
          ?.assignedDriverId == null,
        'assignedDriverId must be null'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 50. Unassign without assignment
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'Unassign with no driver assigned returns 422',
    async () => {
      const r = await request(
        'DELETE',
        `/vehicles/${vehicleId}/assign-driver`,
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 422,
        `Expected 422, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 51. Security
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'SECURITY: Farmer cannot list users (wrong role)',
    async () => {
      const r = await request(
        'GET',
        '/users',
        null,
        {
          Authorization:
            `Bearer ${farmerToken}`,
        }
      );

      assert(
        r.status === 403,
        `Expected 403, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 52. Invalid token
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'SECURITY: Invalid Bearer token returns 401',
    async () => {
      const r = await request(
        'GET',
        '/users/me',
        null,
        {
          Authorization:
            'Bearer invalid.token.here',
        }
      );

      assert(
        r.status === 401,
        `Expected 401, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 53. Provider drivers
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /providers/me/drivers returns own drivers',
    async () => {
      const r = await request(
        'GET',
        '/providers/me/drivers',
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );

      assert(
        Array.isArray(
          r.body.data?.data
        ),
        'data must be array'
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 54. Provider vehicles
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /providers/me/vehicles returns own vehicles',
    async () => {
      const r = await request(
        'GET',
        '/providers/me/vehicles',
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 55. Soft delete driver
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'DELETE /drivers/:id soft-deletes driver',
    async () => {
      const r = await request(
        'DELETE',
        `/drivers/${driverId}`,
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 56. Deleted driver should return 404
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /drivers/:id on deleted driver returns 404',
    async () => {
      const r = await request(
        'GET',
        `/drivers/${driverId}`,
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 404,
        `Expected 404, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 57. Soft delete vehicle
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'DELETE /vehicles/:id soft-deletes vehicle',
    async () => {
      const r = await request(
        'DELETE',
        `/vehicles/${vehicleId}`,
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 200,
        `Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // 58. Deleted vehicle should return 404
  // ────────────────────────────────────────────────────────────────────────────

  await test(
    'GET /vehicles/:id on deleted vehicle returns 404',
    async () => {
      const r = await request(
        'GET',
        `/vehicles/${vehicleId}`,
        null,
        {
          Authorization:
            `Bearer ${providerToken}`,
        }
      );

      assert(
        r.status === 404,
        `Expected 404, got ${r.status}`
      );
    }
  );

  // ────────────────────────────────────────────────────────────────────────────
  // Summary
  // ────────────────────────────────────────────────────────────────────────────

  console.log(
    '\n══════════════════════════════════════════════'
  );

  console.log(
    `  RESULTS: ${passed} passed  |  ${failed} failed`
  );

  console.log(
    '══════════════════════════════════════════════'
  );

  if (failed > 0) {
    console.log('\nFailed tests:');

    results
      .filter(
        (r) => r.result === 'FAIL'
      )
      .forEach((r) => {
        console.log(
          `  ❌ ${r.name}: ${r.error}`
        );
      });

    process.exit(1);
  } else {
    console.log(
      '\n  All tests passed! ✅\n'
    );

    process.exit(0);
  }
};

// ─── Start ─────────────────────────────────────────────────────────────────────

run().catch((err) => {
  console.error(
    'Test runner error:',
    err.message
  );

  process.exit(1);
});
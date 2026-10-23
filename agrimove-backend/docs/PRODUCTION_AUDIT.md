# AgriMove — Production Readiness Audit (Phase 0)
**Date:** August 2026  
**Auditor:** Principal Software Architect  
**Scope:** Complete backend codebase — Sprints 3 & 4  
**Method:** Full file-by-file inspection + global pattern search + test execution

---

## Test Baseline

| Suite | Result | Notes |
|---|---|---|
| `npm run lint` | **PASS — 0 errors, 0 warnings** | ESLint 9.x flat config |
| `npm audit` | **PASS — 0 vulnerabilities** | 627 packages |
| Jest unit tests | **PASS — 14/14** | Token utils, vehicle model, GeoJSON |
| Jest integration tests | **PASS — 30/30** | Auth, health, readiness, headers |
| Jest security tests | **PASS — 28/28** | IDOR, injection, body size |
| **Total** | **72/72 PASS** | All suites clean |

---

## Summary Score

| Category | Score | Trend |
|---|---|---|
| Authentication & Sessions | 19/20 | ↑ Excellent |
| Authorization / RBAC | 17/20 | ↑ Good |
| IDOR Protection | 16/20 | ↑ Good |
| Socket.IO Security | 19/20 | ↑ Fixed |
| Database / Models | 16/20 | ↑ Good |
| API Consistency | 16/20 | Good |
| Configuration | 17/20 | ↑ Good |
| Observability | 17/20 | ↑ Good |
| Error Handling | 18/20 | ↑ Strong |
| Testing Infrastructure | 8/20 | ⚠ Needs expansion |
| Performance | 14/20 | Medium |
| DevOps (Docker/CI) | 14/20 | Present, needs hardening |
| Documentation | 14/20 | Good, incomplete |
| **Overall** | **75/100** | **Not yet production-ready** |

---

## CRITICAL Issues

*Issues that must be fixed before any production deployment.*

### CRIT-1: No OTP brute-force attempt limiting
**File:** `src/modules/auth/auth.service.js` — `verifyEmail()`, `resetPassword()`  
**Issue:** A user can attempt OTP verification an unlimited number of times before expiry. The `authLimiter` (10 req/15min per IP) provides partial protection but does not track attempts per OTP instance. An attacker with multiple IPs could brute-force a 6-digit OTP (1,000,000 combinations) within the 10-minute window.  
**Impact:** Account takeover via OTP brute force.  
**Fix:** Track failed OTP attempts on the user document. After N failures (e.g., 5), invalidate the OTP and require re-request.  
**Severity:** CRITICAL

### CRIT-2: Rate limiter uses `process.env.NODE_ENV === 'test'` directly
**File:** `src/middlewares/rateLimiter.middleware.js` lines 45, 58  
**Issue:** The rate limiter's `skip` function reads `process.env.NODE_ENV` directly rather than from the central `config` module. More critically, **any process that sets `NODE_ENV=test` will bypass all rate limiting**, including a misconfigured production server. This is a security regression risk.  
**Impact:** Rate limiting could be accidentally disabled in production if `NODE_ENV` is set incorrectly.  
**Fix:** Use `config.server.nodeEnv === 'test'` from the config module, and add a production guard: if `NODE_ENV=production`, never skip rate limits regardless of other variables.  
**Severity:** CRITICAL

---

## HIGH Issues

### HIGH-1: Empty module directories with no placeholder or stub
**Directories:** `src/modules/analytics/`, `src/modules/invoices/`, `src/modules/messages/`, `src/modules/notifications/`, `src/modules/quotations/`, `src/modules/reviews/`, `src/modules/settings/`, `src/modules/shipments/`, `src/modules/tracking/`  
**Issue:** These directories are completely empty. When Sprint 5 developers add files, there is no model, no validator stub, no route stub to start from. More importantly, the `routes/index.js` currently contains hard-coded strings like `'/api/v1/shipments (coming)'` — if a developer adds a partial shipment module without wiring it correctly, requests will silently 404 with no clear error.  
**Impact:** Developer confusion, incomplete features accidentally going to production.  
**Fix:** Add a `README.md` or `module.stub.js` to each empty directory documenting its intended design, OR remove the directories until Sprint 5. Keep only what is needed.  
**Severity:** HIGH

### HIGH-2: `GET /api/v1/` exposes sprint planning and internal route structure unauthenticated
**File:** `src/routes/index.js`  
**Issue:** The API info endpoint exposes internal sprint planning comments (`"(coming)"` routes, sprint numbering) to any unauthenticated HTTP client. This provides reconnaissance information to attackers.  
**Impact:** Information disclosure — attackers learn which modules are in development.  
**Fix:** Remove the `sprint5` section from the unauthenticated response, or remove the info endpoint entirely in production. Accept it in development only.  
**Severity:** HIGH

### HIGH-3: `GET /vehicles/:id` — Cloudinary document URLs exposed to all authenticated users
**File:** `src/modules/vehicles/vehicle.service.js` — `getVehicleById()`  
**Issue:** The endpoint returns the full vehicle document including `documents[].url` (Cloudinary URLs for insurance certificates, fitness certificates, permits). Any authenticated user — including Farmers — can access these compliance documents for any vehicle, including those belonging to other providers.  
**Impact:** Sensitive compliance document exposure; potential IDOR on document access.  
**Fix:** Create a tiered response projection: public fields for non-owners, full document for owner + admin.  
**Severity:** HIGH

### HIGH-4: No `.env` pattern in `.gitignore` (uses exact name only)
**File:** `.gitignore`  
**Issue:** The `.gitignore` only contains `.env` (one exact file) but not the pattern `.env.*`. If a developer creates `.env.staging` or `.env.production`, it will not be git-ignored. `.env.test` is intentionally committed (contains no real secrets), but `.env.production` or `.env.local` must never be committed.  
**Impact:** Production credentials could be accidentally committed.  
**Fix:** Change `.env` in `.gitignore` to `.env` (keep exact) and add `!.env.test` with `!.env.example` as explicit exceptions, plus add `.env.*` as a pattern.  
**Severity:** HIGH

### HIGH-5: `toSafeObject()` used in auth service but `req.user` is now lean
**File:** `src/modules/auth/auth.service.js` — `register()`, `verifyEmail()`, `login()`  
**Issue:** These functions call `user.toSafeObject()` on Mongoose document instances — this works correctly. However, `getCurrentUser()` handles a plain lean object and uses `{ ...user }` + deletes. There is an inconsistency in approach. If a future developer calls `user.toSafeObject()` on a lean object, it will throw `TypeError: user.toSafeObject is not a function`.  
**Impact:** Potential runtime errors if the distinction between Mongoose documents and lean objects is not maintained.  
**Fix:** Create a standalone `toSafeUser(user)` utility function that works on both Mongoose documents and plain objects. Replace all `user.toSafeObject()` calls with it.  
**Severity:** HIGH

### HIGH-6: `logisticsProvider.service.js` — `listPendingProviders` does not use `paginate()`
**File:** `src/modules/logistics/logisticsProvider.service.js`  
**Issue:** `listPendingProviders` calls `paginate()` correctly, but the `listProviders` function with the admin role filter uses `paginate()` with a dynamic filter. This is fine. However, the `getAuditLogs` function in `auditlog.service.js` uses a raw `.find()` with manual `.skip()` and `.limit()` instead of the shared `paginate()` utility. This duplicates pagination logic and doesn't return the standard `{ data, pagination }` envelope.  
**Impact:** Inconsistent pagination responses; audit log endpoint returns `{ logs, total, page, totalPages }` instead of standard `{ data, pagination }`.  
**Fix:** Refactor `getAuditLogs` to use `paginate()` or document the divergence as intentional.  
**Severity:** HIGH

---

## MEDIUM Issues

### MEDIUM-1: `authLimiter` applied to ALL auth routes including `GET /auth/me`
**File:** `src/modules/auth/auth.routes.js`  
**Issue:** `router.use(authLimiter)` applies the 10 req/15min limit to ALL routes including the frequently-called `GET /auth/me`. A React SPA that checks auth state every 30 seconds will hit this limit for legitimate users.  
**Fix:** Apply `authLimiter` only to routes that are brute-force targets: `register`, `login`, `verify-email`, `resend-otp`, `forgot-password`, `reset-password`. Leave `me`, `logout`, `refresh`, `change-password` on the global limiter.  
**Severity:** MEDIUM

### MEDIUM-2: Rate limiter only global + auth — missing upload-specific limiter
**Files:** `src/modules/*/vehicle.routes.js`, `src/modules/*/driver.routes.js`, `src/modules/logistics/logisticsProvider.routes.js`  
**Issue:** File upload endpoints (avatar, documents, vehicle photos) only use the global 100 req/15min limiter. Upload routes are expensive (memory usage, Cloudinary API calls). A malicious user could flood uploads.  
**Fix:** Add a dedicated upload rate limiter (e.g., 10 req/15min) to all file upload routes.  
**Severity:** MEDIUM

### MEDIUM-3: `authenticate.middleware.js` loads `avatar` and `notificationPreferences` unnecessarily on every request
**File:** `src/middlewares/authenticate.middleware.js`  
**Issue:** The projection includes `avatar` and `notificationPreferences` which are not used for authentication decisions. Only `_id`, `role`, `status`, `isEmailVerified`, `isDeleted` are needed.  
**Impact:** ~200–400 extra bytes per request on the authentication DB query.  
**Fix:** Remove `avatar` and `notificationPreferences` from the authentication projection. Services that need these fields should fetch them explicitly.  
**Severity:** MEDIUM

### MEDIUM-4: `vehicle.service.js` — `resolveProvider()` called repeatedly, creating N+1 pattern
**File:** `src/modules/vehicles/vehicle.service.js`  
**Issue:** `resolveProvider(actorUserId)` is called at the start of `createVehicle`, `listVehicles`, `getMyVehicles`, `updateVehicle`, `updateVehicleStatus`, `uploadVehicleDocument`, `deleteVehicleDocument`, `deleteVehicle`, `getAvailableVehicles`, `assignDriver`, `unassignDriver`. Each call performs a separate `LogisticsProvider.findOne({ userId })`. For a provider making multiple calls in a session, this is acceptable. But for any operation that calls multiple service methods (e.g., a batch operation), it would be N queries.  
**Impact:** Moderate — acceptable for current single-operation flows but becomes a problem in batch/Sprint 5 contexts.  
**Severity:** MEDIUM

### MEDIUM-5: `driver.service.js` — duplicate provider lookup in `listDrivers`
**File:** `src/modules/drivers/driver.service.js`  
**Issue:** When a `LOGISTICS_PROVIDER` calls `listDrivers`, the service performs `LogisticsProvider.findOne({ userId })`. This is a second DB query after the already-completed authentication lookup. The `providerId` should ideally be cached in `req.user` or fetched once and passed down.  
**Impact:** One extra DB query per list operation for providers.  
**Severity:** MEDIUM

### MEDIUM-6: `sendEmail.js` uses inline HTML templates — no template engine
**File:** `src/utils/sendEmail.js`  
**Issue:** All 6 email templates are inline HTML strings. This is maintainable for 6 templates but will become unmanageable as the system grows (shipment updates, invoice emails, etc.). Any change to the brand design requires editing source code.  
**Fix:** Introduce a simple template engine (Handlebars or Pug) or use a templates directory with `.hbs` files. Low priority for current scope but should be planned for Sprint 5 when notification volume increases.  
**Severity:** MEDIUM

### MEDIUM-7: `.env.test` uses `127.0.0.1:27017` — requires local MongoDB
**File:** `.env.test`  
**Issue:** Tests require a running local MongoDB instance. If the developer doesn't have MongoDB installed locally (e.g., they use Atlas only), tests will fail. There is no fallback to `mongodb-memory-server`.  
**Impact:** Developer onboarding friction. CI works because MongoDB is started as a service job.  
**Fix:** Configure `mongodb-memory-server` as an optional fallback in `globalSetup.js` if `MONGODB_URI` points to localhost and the connection fails.  
**Severity:** MEDIUM

### MEDIUM-8: Tests in root directory — `test-sprint4.js`, `test-geojson.js`
**Files:** `test-sprint4.js`, `test-geojson.js`  
**Issue:** Legacy hand-written test files remain in the project root. These are not run by Jest. They manually start servers and make HTTP requests using `http` module. They are now superseded by the Jest test suite but not removed.  
**Impact:** Confusion about which tests are authoritative; `check-syntax.js` also remains in root.  
**Fix:** Move to `tests/legacy/` and document clearly, or remove entirely.  
**Severity:** MEDIUM

---

## LOW Issues

### LOW-1: `nodemon.json` watches source but not `.env`
**File:** `nodemon.json`  
**Issue:** Changing environment variables requires manually restarting the dev server. Minor developer experience issue.  
**Severity:** LOW

### LOW-2: `Dockerfile` uses `FROM node:20-alpine` without a pinned digest
**File:** `Dockerfile`  
**Issue:** The `node:20-alpine` tag can change. In production, pin to a digest for reproducible builds.  
**Fix:** Use `node:20.18-alpine` (pinned minor) or a digest.  
**Severity:** LOW

### LOW-3: `docker-compose.yml` MongoDB image `mongo:7.0-jammy` is large
**File:** `docker-compose.yml`  
**Issue:** The full Ubuntu-based Jammy image is ~600MB. The Alpine variant (`mongo:7.0`) is significantly smaller.  
**Severity:** LOW

### LOW-4: Missing `docker-compose.test.yml` (CI spec requested it)
**Issue:** Only `docker-compose.yml` exists for development. The specification calls for a `docker-compose.test.yml` for isolated test runs.  
**Severity:** LOW

### LOW-5: `.eslintrc.cjs` exists alongside `eslint.config.js` — duplicate config
**Files:** `.eslintrc.cjs`, `eslint.config.js`  
**Issue:** Both ESLint config files exist. ESLint 9 uses `eslint.config.js` — `.eslintrc.cjs` is ignored but confusing.  
**Fix:** Delete `.eslintrc.cjs`.  
**Severity:** LOW

### LOW-6: `check-syntax.js` helper script in root
**File:** `check-syntax.js`  
**Issue:** Developer helper script committed to root. Not harmful but adds clutter.  
**Fix:** Add to `scripts/` directory or remove.  
**Severity:** LOW

### LOW-7: Missing `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/OBSERVABILITY.md`, `docs/API.md`
**Issue:** Several documentation files referenced in the specification do not exist yet.  
**Severity:** LOW

### LOW-8: `auditlog.model.js` `targetModel` enum is incomplete
**File:** `src/modules/auditlog/auditlog.model.js`  
**Issue:** `targetModel` enum includes `'Shipment'`, `'Invoice'`, `'Quotation'` which don't exist yet. Mongoose validation will block audit events for these models until they are created. The enum should either be removed (use a string type) or only include existing models.  
**Impact:** Audit log entries for shipment-related events will fail with a Mongoose validation error in Sprint 5.  
**Fix:** Remove the `targetModel` enum constraint and use a plain String, or add all planned models upfront.  
**Severity:** LOW (becomes HIGH in Sprint 5)

---

## Architecture Assessment

### What is correct and must NOT be changed

| Component | Assessment |
|---|---|
| JWT access/refresh token architecture | ✅ Correct — rotation, reuse detection, HttpOnly cookie |
| bcrypt password hashing (12 rounds) | ✅ Correct |
| OTP generation with `crypto.randomInt()` | ✅ Correct |
| OTP hashing with bcrypt | ✅ Correct |
| Zod strict schema validation | ✅ Correct |
| RBAC middleware pattern | ✅ Correct |
| Service-layer ownership checks | ✅ Correct |
| Soft delete implementation | ✅ Correct — query middleware on all 4 models |
| GeoJSON 2dsphere sparse index fix | ✅ Correct — pre-save hook with `_doc` access |
| Socket.IO JWT handshake authentication | ✅ Correct — CRIT-1 from prior audit is fixed |
| Provider visibility filter (VERIFIED only for non-admins) | ✅ Correct — CRIT-2 from prior audit is fixed |
| Request correlation IDs | ✅ Correct |
| `requestId` in error responses | ✅ Correct |
| CORS from environment config | ✅ Correct — no hardcoded origins |
| Cookie `secure` from config not `process.env` | ✅ Correct |
| Helmet security headers | ✅ Correct |
| HPP protection | ✅ Correct |
| MongoDB injection sanitization | ✅ Correct |
| XSS sanitization | ✅ Correct |
| Body size limit (10kb) | ✅ Correct |
| Multer memory storage | ✅ Correct |
| MIME type allowlist | ✅ Correct |
| Vehicle year runtime validator | ✅ Correct — fixed in hardening sprint |
| Paginate utility (capped at 100) | ✅ Correct |
| Audit log TTL index | ✅ Correct |
| Graceful shutdown (SIGTERM/SIGINT) | ✅ Correct |
| `/health` liveness probe | ✅ Correct |
| `/ready` readiness probe | ✅ Correct |
| Winston production logging | ✅ Correct |
| Morgan with requestId token | ✅ Correct |
| Error handler with requestId | ✅ Correct |

---

## Prioritized Fix List

### Must fix before Phase 1 proceeds

1. **CRIT-1**: OTP brute-force limiting — add attempt counter to user document
2. **CRIT-2**: Rate limiter `process.env` direct read — use `config.server.nodeEnv` + production guard
3. **HIGH-4**: `.gitignore` pattern — add `.env.*` with explicit exceptions
4. **HIGH-5**: `toSafeUser()` utility — standardize lean vs document handling
5. **LOW-5**: Delete `.eslintrc.cjs` — duplicate ESLint config

### Should fix in Phase 1

6. **HIGH-1**: Remove/stub empty module directories
7. **HIGH-2**: Protect `/api/v1/` info endpoint in production
8. **HIGH-3**: Vehicle document URL projection (tiered response)
9. **HIGH-6**: Standardize `getAuditLogs` pagination to use `paginate()`
10. **MEDIUM-1**: Fix `authLimiter` scope — only on brute-force targets
11. **MEDIUM-3**: Tighten authenticate middleware projection

### Backlog (Phase 2+)

12. **MEDIUM-2**: Upload-specific rate limiter
13. **MEDIUM-4/5**: Provider lookup optimization
14. **MEDIUM-7**: MongoDB memory server fallback for tests
15. **MEDIUM-8**: Remove legacy test files
16. **LOW-8**: Fix `auditlog.model.js` targetModel enum for Sprint 5

---

## Files to Change in Phase 1

| File | Change | Risk |
|---|---|---|
| `src/middlewares/rateLimiter.middleware.js` | Use `config.server.nodeEnv`; add production guard | Low — config already exists |
| `src/modules/users/user.model.js` | Add `otpAttempts` field for OTP brute-force tracking | Low — additive |
| `src/modules/auth/auth.service.js` | Increment `otpAttempts` on failure; invalidate after N | Medium — touches auth flow |
| `src/utils/safeUser.js` | Create standalone `toSafeUser()` utility | Low — new file |
| `src/modules/auth/auth.service.js` | Replace `.toSafeObject()` calls with `toSafeUser()` | Low — refactor |
| `.gitignore` | Add `.env.*` pattern with exceptions | Low |
| `.eslintrc.cjs` | Delete | Low |
| `src/middlewares/authenticate.middleware.js` | Remove `avatar` + `notificationPreferences` from projection | Low |
| `src/modules/auth/auth.routes.js` | Move `authLimiter` to specific brute-force routes only | Low |

---

## No-Change Confirmation

The following will **NOT** be changed because they are correct:

- JWT generation, verification, type guards (`src/utils/generateTokens.js`)
- Refresh token rotation + reuse detection (`src/modules/auth/auth.service.js`)
- Socket.IO JWT authentication (`src/config/socket.js`)
- Provider list filter VERIFIED-only for non-admins (`src/modules/logistics/logisticsProvider.service.js`)
- GeoJSON pre-save hook + sparse index (`src/modules/users/user.model.js`, `src/modules/drivers/driver.model.js`)
- Ownership check utilities (`src/utils/ownershipCheck.js`)
- Paginate utility (`src/utils/paginate.js`)
- All four soft-delete query middleware implementations
- CORS origin from env config (`src/app.js`)
- Helmet, HPP, sanitize, rate limit middleware stack
- All existing 72 passing tests

---

*Phase 0 complete. Awaiting approval to proceed to Phase 1.*

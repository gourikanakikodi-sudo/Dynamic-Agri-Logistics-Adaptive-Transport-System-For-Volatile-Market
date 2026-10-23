# AgriMove — Sprint 4 Completion Report
## Core User & Logistics Management

**Status:** COMPLETE  
**Tests:** 58 passed / 0 failed  
**Server:** Verified running on Node 24, MongoDB 7 (local), NODE_ENV=test

---

## Modules Implemented

| Module              | Status    | Files                                           |
|---------------------|-----------|-------------------------------------------------|
| User Profile        | COMPLETE  | user.model.js, user.service.js, user.controller.js, user.routes.js, user.validator.js |
| Logistics Provider  | COMPLETE  | logisticsProvider.model.js, .service.js, .controller.js, .routes.js, .validator.js |
| Driver              | COMPLETE  | driver.model.js, driver.service.js, driver.controller.js, driver.routes.js, driver.validator.js |
| Vehicle             | COMPLETE  | vehicle.model.js, vehicle.service.js, vehicle.controller.js, vehicle.routes.js, vehicle.validator.js |
| Driver↔Vehicle Assign | COMPLETE | Implemented in vehicle.service.js + vehicle.routes.js |
| Audit Log           | COMPLETE  | auditlog.model.js, auditlog.service.js |

---

## APIs Implemented

### User — /api/v1/users

| Method | Endpoint                            | Auth    | Role         |
|--------|-------------------------------------|---------|--------------|
| GET    | /users/me                           | Bearer  | Any          |
| PATCH  | /users/me                           | Bearer  | Any          |
| PATCH  | /users/me/avatar                    | Bearer  | Any          |
| PATCH  | /users/me/password                  | Bearer  | Any          |
| PATCH  | /users/me/address                   | Bearer  | Any          |
| PATCH  | /users/me/notification-preferences  | Bearer  | Any          |
| GET    | /users/:id                          | Bearer  | Any          |
| GET    | /users                              | Bearer  | ADMIN/SUPER  |
| PATCH  | /users/:id/status                   | Bearer  | ADMIN/SUPER  |
| DELETE | /users/:id                          | Bearer  | ADMIN/SUPER  |

### Logistics Providers — /api/v1/logistics-providers

| Method | Endpoint                                    | Auth    | Role              |
|--------|---------------------------------------------|---------|-------------------|
| POST   | /logistics-providers                        | Bearer  | LOGISTICS_PROVIDER |
| GET    | /logistics-providers/me                     | Bearer  | LOGISTICS_PROVIDER |
| PATCH  | /logistics-providers/me                     | Bearer  | LOGISTICS_PROVIDER |
| PATCH  | /logistics-providers/me/service-zones       | Bearer  | LOGISTICS_PROVIDER |
| POST   | /logistics-providers/me/documents           | Bearer  | LOGISTICS_PROVIDER |
| DELETE | /logistics-providers/me/documents/:id       | Bearer  | LOGISTICS_PROVIDER |
| GET    | /logistics-providers/:id                    | Bearer  | Any               |
| GET    | /logistics-providers                        | Bearer  | Any               |

### Admin Verification — /api/v1/admin/logistics-providers

| Method | Endpoint                                        | Auth    | Role        |
|--------|-------------------------------------------------|---------|-------------|
| GET    | /admin/logistics-providers/pending              | Bearer  | ADMIN/SUPER |
| PATCH  | /admin/logistics-providers/:id/approve          | Bearer  | ADMIN/SUPER |
| PATCH  | /admin/logistics-providers/:id/reject           | Bearer  | ADMIN/SUPER |
| PATCH  | /admin/logistics-providers/:id/suspend          | Bearer  | ADMIN/SUPER |

### Drivers — /api/v1/drivers

| Method | Endpoint                        | Auth    | Role                          |
|--------|---------------------------------|---------|-------------------------------|
| POST   | /drivers                        | Bearer  | LOGISTICS_PROVIDER            |
| GET    | /drivers                        | Bearer  | LOGISTICS_PROVIDER/ADMIN      |
| GET    | /drivers/available              | Bearer  | LOGISTICS_PROVIDER/ADMIN      |
| GET    | /drivers/:id                    | Bearer  | Any authenticated             |
| PATCH  | /drivers/:id                    | Bearer  | LOGISTICS_PROVIDER/ADMIN      |
| PATCH  | /drivers/:id/availability       | Bearer  | DRIVER/LOGISTICS_PROVIDER/ADMIN |
| PATCH  | /drivers/:id/location           | Bearer  | DRIVER only                   |
| PATCH  | /drivers/:id/license            | Bearer  | LOGISTICS_PROVIDER/ADMIN      |
| DELETE | /drivers/:id                    | Bearer  | LOGISTICS_PROVIDER/ADMIN      |
| GET    | /providers/me/drivers           | Bearer  | LOGISTICS_PROVIDER            |

### Vehicles — /api/v1/vehicles

| Method | Endpoint                                       | Auth    | Role                     |
|--------|------------------------------------------------|---------|--------------------------|
| POST   | /vehicles                                      | Bearer  | LOGISTICS_PROVIDER       |
| GET    | /vehicles                                      | Bearer  | Any authenticated        |
| GET    | /vehicles/available                            | Bearer  | LOGISTICS_PROVIDER/ADMIN |
| GET    | /vehicles/:id                                  | Bearer  | Any authenticated        |
| PATCH  | /vehicles/:id                                  | Bearer  | LOGISTICS_PROVIDER/ADMIN |
| PATCH  | /vehicles/:id/status                           | Bearer  | LOGISTICS_PROVIDER/ADMIN |
| POST   | /vehicles/:id/documents                        | Bearer  | LOGISTICS_PROVIDER/ADMIN |
| DELETE | /vehicles/:id/documents/:documentId            | Bearer  | LOGISTICS_PROVIDER/ADMIN |
| DELETE | /vehicles/:id                                  | Bearer  | LOGISTICS_PROVIDER/ADMIN |
| POST   | /vehicles/:vehicleId/assign-driver/:driverId   | Bearer  | LOGISTICS_PROVIDER       |
| DELETE | /vehicles/:vehicleId/assign-driver             | Bearer  | LOGISTICS_PROVIDER       |
| GET    | /providers/me/vehicles                         | Bearer  | LOGISTICS_PROVIDER       |

---

## RBAC Matrix

| Operation                   | FARMER | BUYER | PROVIDER | DRIVER | ADMIN | SUPER |
|-----------------------------|--------|-------|----------|--------|-------|-------|
| Own profile CRUD            | ✓      | ✓     | ✓        | ✓      | ✓     | ✓     |
| Change own password         | ✓      | ✓     | ✓        | ✓      | ✓     | ✓     |
| Upload own avatar           | ✓      | ✓     | ✓        | ✓      | ✓     | ✓     |
| Manage own provider         | ✗      | ✗     | ✓        | ✗      | ✓     | ✓     |
| Upload provider documents   | ✗      | ✗     | ✓        | ✗      | ✓     | ✓     |
| Create/manage own drivers   | ✗      | ✗     | ✓        | ✗      | ✓     | ✓     |
| Update own availability     | ✗      | ✗     | ✓        | ✓      | ✓     | ✓     |
| Update own GPS location     | ✗      | ✗     | ✗        | ✓      | ✗     | ✗     |
| Create/manage own vehicles  | ✗      | ✗     | ✓        | ✗      | ✓     | ✓     |
| Assign driver to vehicle    | ✗      | ✗     | ✓        | ✗      | ✓     | ✓     |
| Verify providers            | ✗      | ✗     | ✗        | ✗      | ✓     | ✓     |
| Admin user management       | ✗      | ✗     | ✗        | ✗      | ✓     | ✓     |
| Read audit logs             | ✗      | ✗     | ✗        | ✗      | ✓     | ✓     |

---

## Ownership Security Rules

1. **Provider profile** — `provider.userId === authenticatedUser._id`
2. **Driver** — `driver.providerId === provider._id` where `provider.userId === actor._id`
3. **Vehicle** — `vehicle.providerId === provider._id` where `provider.userId === actor._id`
4. **Assignment** — both `driver.providerId` and `vehicle.providerId` must equal the same `provider._id`
5. **Driver can only update own** — `linkedDriver.userId === actor._id`
6. No client-supplied `providerId` is ever trusted for ownership — always derived from `req.user._id`

---

## Audit Events Implemented

| Event                        | Trigger                              |
|------------------------------|--------------------------------------|
| PROVIDER_REGISTERED          | Provider profile creation            |
| PROVIDER_UPDATED             | Profile / service zone update        |
| PROVIDER_VERIFIED            | Admin approves provider              |
| PROVIDER_REJECTED            | Admin rejects provider               |
| PROVIDER_SUSPENDED           | Admin suspends provider              |
| PROVIDER_DOCUMENT_UPLOADED   | Document added to provider           |
| PROVIDER_DOCUMENT_DELETED    | Document removed from provider       |
| DRIVER_CREATED               | Driver added to roster               |
| DRIVER_UPDATED               | Driver profile updated               |
| DRIVER_REMOVED               | Driver soft-deleted                  |
| DRIVER_STATUS_CHANGED        | Driver availability updated          |
| DRIVER_LICENSE_UPLOADED      | License document uploaded            |
| VEHICLE_CREATED              | Vehicle added to fleet               |
| VEHICLE_UPDATED              | Vehicle details updated              |
| VEHICLE_STATUS_CHANGED       | Vehicle status transition            |
| VEHICLE_DOCUMENT_UPLOADED    | Document added to vehicle            |
| VEHICLE_REMOVED              | Vehicle soft-deleted                 |
| DRIVER_VEHICLE_ASSIGNED      | Driver assigned to vehicle           |
| DRIVER_VEHICLE_UNASSIGNED    | Driver unassigned from vehicle       |
| USER_PROFILE_UPDATED         | User profile / address updated       |
| USER_STATUS_CHANGED          | Admin changes user status            |
| USER_DELETED                 | Admin soft-deletes user              |
| PASSWORD_CHANGED             | (via auth.service — Sprint 3)        |

---

## Key Bug Fixes Applied in Sprint 4

| Bug | Description | Fix |
|-----|-------------|-----|
| BUG-1 | Sprint 4 routes not mounted | Rewrote `routes/index.js` to mount all Sprint 4 routers |
| BUG-2 | `PATCH /users/me/password` missing | Added route + controller handler delegating to `auth.service.changePassword` |
| BUG-3 | Driver service used `DRIVER_ASSIGNED` audit event for update | Changed to `DRIVER_UPDATED`, added `DRIVER_STATUS_CHANGED`, `DRIVER_LICENSE_UPLOADED` |
| BUG-4 | Vehicle assignment used `VEHICLE_ADDED` audit event | Changed to `DRIVER_VEHICLE_ASSIGNED` / `DRIVER_VEHICLE_UNASSIGNED` / `VEHICLE_STATUS_CHANGED` |
| BUG-5 | Logistics provider service used `ADMIN_ACTION` for own-provider updates | Changed to `PROVIDER_UPDATED`, `PROVIDER_DOCUMENT_UPLOADED`, `PROVIDER_DOCUMENT_DELETED` |
| BUG-6 | GeoJSON `2dsphere` index failed on every user registration | Rewrote `addressSchema` and `locationSchema` using `Mixed` fields + pre-save hook with `_doc` access to strip invalid coordinates before insert |
| BUG-7 | `socket.io` not installed | `npm install socket.io@4.8.1` |
| BUG-8 | Rate limiter blocked test suite execution | Server restarted with `NODE_ENV=test` which activates the `skip()` function in both rate limiters |

---

## Files Created (Sprint 4)

```
src/constants/auditEvents.constants.js     (expanded — all Sprint 4 events added)
src/constants/providerTypes.constants.js   (new)
src/constants/vehicleStatus.constants.js   (new)
src/constants/driverStatus.constants.js    (new)
src/utils/paginate.js                      (new)
src/utils/ownershipCheck.js                (new)
src/modules/auditlog/auditlog.model.js     (new)
src/modules/auditlog/auditlog.service.js   (new)
src/modules/users/user.validator.js        (new)
src/modules/users/user.service.js          (new)
src/modules/users/user.controller.js       (new)
src/modules/users/user.routes.js           (new)
src/modules/logistics/logisticsProvider.model.js      (new)
src/modules/logistics/logisticsProvider.validator.js  (new)
src/modules/logistics/logisticsProvider.service.js    (new)
src/modules/logistics/logisticsProvider.controller.js (new)
src/modules/logistics/logisticsProvider.routes.js     (new)
src/modules/drivers/driver.model.js        (new)
src/modules/drivers/driver.validator.js    (new)
src/modules/drivers/driver.service.js      (new)
src/modules/drivers/driver.controller.js   (new)
src/modules/drivers/driver.routes.js       (new)
src/modules/vehicles/vehicle.model.js      (new)
src/modules/vehicles/vehicle.validator.js  (new)
src/modules/vehicles/vehicle.service.js    (new)
src/modules/vehicles/vehicle.controller.js (new)
src/modules/vehicles/vehicle.routes.js     (new)
test-sprint4.js                            (new — test suite, 58 tests)
test-geojson.js                            (new — GeoJSON-specific tests, 7 tests)
docs/SPRINT_4.md                           (this file)
```

## Files Modified (Sprint 4)

```
src/routes/index.js                        (Sprint 4 routes mounted)
src/modules/users/user.model.js            (GeoJSON fix: Mixed coordinates + pre-save hook)
src/modules/drivers/driver.model.js        (GeoJSON fix: Mixed currentLocation + pre-save hook)
src/modules/drivers/driver.service.js      (audit events fixed, updateLocation $set fixed)
src/modules/vehicles/vehicle.service.js    (audit events fixed)
src/modules/logistics/logisticsProvider.service.js (audit events fixed)
src/modules/users/user.controller.js       (changePassword handler added)
src/modules/users/user.routes.js           (changePasswordSchema imported, password route added)
.env                                       (NODE_ENV=test for rate limiter skip)
package.json                               (socket.io@4.8.1 added)
```

## Packages Added

| Package    | Version | Reason                       |
|------------|---------|------------------------------|
| socket.io  | 4.8.1   | Required by server.js (Sprint 3) — was missing from node_modules |

---

## Test Results

```
Minimal GeoJSON Tests: 7/7 passed
Sprint 4 API Tests:   58/58 passed
Exit code: 0
```

---

## Server Start Command

```bash
# Development (with logging)
NODE_ENV=development npm run dev

# Test (rate limiting disabled, no console logs)
NODE_ENV=test node server.js
```

---

## Known Issues / Limitations

None for Sprint 4 scope. All required functionality is implemented and verified.

The following are intentionally deferred to later sprints:
- Admin audit log read endpoints (AuditLog model + service exist; routes deferred to Sprint 6)
- Review/Rating module (V2)
- Agent module (V2)
- Payment gateway (V2)

---

## Sprint 5 Prerequisites

Before Sprint 5 (Shipment & Quotation Management), ensure:
1. A real MongoDB Atlas URI is configured in `.env`
2. `NODE_ENV=development` for production-like logging
3. At least one verified LOGISTICS_PROVIDER exists in the database
4. At least one FARMER and one BUYER exist in the database

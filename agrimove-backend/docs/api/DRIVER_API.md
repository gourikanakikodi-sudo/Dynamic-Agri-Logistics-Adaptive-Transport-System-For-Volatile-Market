# AgriMove API — Driver Module
## Complete API Reference

Base URL: `/api/v1/drivers` and `/api/v1/providers/me/drivers`

---

## Endpoints

| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/drivers` | LOGISTICS_PROVIDER | Add driver to roster |
| GET | `/drivers` | LOGISTICS_PROVIDER, ADMIN | List drivers |
| GET | `/drivers/available` | LOGISTICS_PROVIDER, ADMIN | List available drivers |
| GET | `/drivers/:id` | Any authenticated | Get driver by ID |
| PATCH | `/drivers/:id` | LOGISTICS_PROVIDER, ADMIN | Update driver profile |
| PATCH | `/drivers/:id/availability` | DRIVER, LOGISTICS_PROVIDER, ADMIN | Update availability |
| PATCH | `/drivers/:id/location` | DRIVER only | Update GPS location |
| PATCH | `/drivers/:id/license` | LOGISTICS_PROVIDER, ADMIN | Upload license document |
| DELETE | `/drivers/:id` | LOGISTICS_PROVIDER, ADMIN | Soft-delete driver |
| GET | `/providers/me/drivers` | LOGISTICS_PROVIDER | Own roster |

---

## Ownership Security

- A logistics provider can only see and modify their own drivers
- Provider ID is never trusted from request body — derived from `req.user._id`
- `driver.providerId === provider._id where provider.userId === req.user._id`

---

### POST /api/v1/drivers

Adds a user to the provider's driver roster. The `userId` must reference an existing user with role `DRIVER`.

**Request:**
```json
{
  "userId": "665a1b2c3d4e5f6789abcd01",
  "licenseNumber": "MH0120000001234",
  "licenseType": "HMV",
  "licenseExpiry": "2029-06-30",
  "employeeId": "STS-DRV-007"
}
```

**License Types:** `LMV`, `HMV`, `HTV`, `LMV_HMV`

---

### PATCH /api/v1/drivers/:id/location

Can only be called by the driver themselves.

**Request:**
```json
{ "longitude": 73.8567, "latitude": 18.5204 }
```

Stored as GeoJSON: `{ type: 'Point', coordinates: [lng, lat], updatedAt: Date }`

---

### PATCH /api/v1/drivers/:id/availability

**Availability values:** `AVAILABLE`, `ON_TRIP`, `OFF_DUTY`, `ON_LEAVE`

---

### DELETE /api/v1/drivers/:id

Soft-deletes the driver (sets `isDeleted: true`, `isActive: false`).
Rejected if driver's availability is `ON_TRIP`.

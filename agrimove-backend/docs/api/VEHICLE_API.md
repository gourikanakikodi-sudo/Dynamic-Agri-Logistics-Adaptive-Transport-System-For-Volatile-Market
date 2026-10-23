# AgriMove API — Vehicle Module
## Complete API Reference

Base URL: `/api/v1/vehicles` and `/api/v1/providers/me/vehicles`

---

## Vehicle Status Lifecycle

```
AVAILABLE → ASSIGNED → IN_SERVICE → AVAILABLE
AVAILABLE → MAINTENANCE → AVAILABLE
AVAILABLE → INACTIVE
MAINTENANCE → INACTIVE
```

Invalid transitions are rejected with `422 Unprocessable Entity`.

---

## Endpoints

| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/vehicles` | LOGISTICS_PROVIDER | Add vehicle to fleet |
| GET | `/vehicles` | Any authenticated | List vehicles |
| GET | `/vehicles/available` | LOGISTICS_PROVIDER, ADMIN | List available vehicles |
| GET | `/vehicles/:id` | Any authenticated | Get vehicle by ID |
| PATCH | `/vehicles/:id` | LOGISTICS_PROVIDER, ADMIN | Update vehicle info |
| PATCH | `/vehicles/:id/status` | LOGISTICS_PROVIDER, ADMIN | Change operational status |
| POST | `/vehicles/:id/documents` | LOGISTICS_PROVIDER, ADMIN | Upload vehicle document |
| DELETE | `/vehicles/:id/documents/:docId` | LOGISTICS_PROVIDER, ADMIN | Remove document |
| DELETE | `/vehicles/:id` | LOGISTICS_PROVIDER, ADMIN | Soft-delete vehicle |
| POST | `/vehicles/:vehicleId/assign-driver/:driverId` | LOGISTICS_PROVIDER | Assign driver |
| DELETE | `/vehicles/:vehicleId/assign-driver` | LOGISTICS_PROVIDER | Unassign driver |
| GET | `/providers/me/vehicles` | LOGISTICS_PROVIDER | Own fleet |

---

### POST /api/v1/vehicles

**Request:**
```json
{
  "vehicleType": "TRUCK",
  "make": "Tata",
  "model": "LPT 1916",
  "year": 2021,
  "registrationNumber": "MH12AB1234",
  "capacity": {
    "weightTons": 16,
    "volumeCubicFt": 1200
  }
}
```

**Vehicle Types:** `TRUCK`, `MINI_TRUCK`, `PICKUP_VAN`, `TEMPO`, `CONTAINER_TRUCK`, `REFRIGERATED_TRUCK`

**Year validation:** Must be between 1990 and the current year (evaluated at runtime).

**Errors:**
- `409` — Registration number already exists

---

### POST /api/v1/vehicles/:vehicleId/assign-driver/:driverId

Assigns a driver to a vehicle. Business rules enforced:
1. Both vehicle and driver must belong to the same provider
2. Vehicle must be `AVAILABLE`
3. Driver must be `AVAILABLE`
4. Driver must not already have an assigned vehicle

**Success:** Vehicle status changes to `ASSIGNED`, driver's `assignedVehicleId` is set.

**Errors:**
- `403` — Cross-provider assignment attempt
- `409` — Driver already assigned to another vehicle
- `422` — Vehicle not AVAILABLE or driver not AVAILABLE

---

### DELETE /api/v1/vehicles/:vehicleId/assign-driver

Unassigns the current driver from the vehicle.

**Errors:**
- `422` — No driver assigned
- `422` — Vehicle is IN_SERVICE (cannot unassign during active delivery)

---

### Document Types

For `POST /vehicles/:id/documents`:
- `INSURANCE`
- `FITNESS_CERT`
- `PERMIT`
- `PUC`
- `OTHER`

Files: JPEG, PNG, WebP, PDF. Max 5MB each. Max 6 documents per vehicle.

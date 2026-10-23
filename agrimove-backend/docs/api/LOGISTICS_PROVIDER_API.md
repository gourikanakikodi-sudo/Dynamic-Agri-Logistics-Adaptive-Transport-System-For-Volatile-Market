# AgriMove API — Logistics Provider Module
## Complete API Reference

Base URL: `/api/v1/logistics-providers` and `/api/v1/admin/logistics-providers`

---

## Provider Lifecycle

```
PENDING → VERIFIED → SUSPENDED
PENDING → REJECTED
```

A provider can only accept shipments when `verificationStatus === 'VERIFIED'` and `isActive === true`.

---

## Public/Provider Endpoints

| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/logistics-providers` | LOGISTICS_PROVIDER | Create provider profile |
| GET | `/logistics-providers/me` | LOGISTICS_PROVIDER | Get own profile |
| PATCH | `/logistics-providers/me` | LOGISTICS_PROVIDER | Update own profile |
| PATCH | `/logistics-providers/me/service-zones` | LOGISTICS_PROVIDER | Update service zones |
| POST | `/logistics-providers/me/documents` | LOGISTICS_PROVIDER | Upload business document |
| DELETE | `/logistics-providers/me/documents/:id` | LOGISTICS_PROVIDER | Remove document |
| GET | `/logistics-providers/:id` | Any (authenticated) | Get provider by ID |
| GET | `/logistics-providers` | Any (authenticated) | List providers (verified only for non-admins) |

## Admin Endpoints

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/admin/logistics-providers/pending` | ADMIN/SUPER_ADMIN | List pending verification queue |
| PATCH | `/admin/logistics-providers/:id/approve` | ADMIN/SUPER_ADMIN | Approve provider |
| PATCH | `/admin/logistics-providers/:id/reject` | ADMIN/SUPER_ADMIN | Reject with reason |
| PATCH | `/admin/logistics-providers/:id/suspend` | ADMIN/SUPER_ADMIN | Suspend provider |

---

### POST /api/v1/logistics-providers

Creates a logistics provider profile linked to the authenticated user.
One user account can have only one provider profile.

**Request:**
```json
{
  "providerType": "FLEET_OPERATOR",
  "companyName": "Shivaji Transport Services",
  "ownerName": "Suresh Bhosale",
  "contactEmail": "suresh@shivaji.com",
  "contactPhone": "9823456789",
  "serviceZones": ["Pune", "Nashik", "Ahmednagar"],
  "gstNumber": "27AABCS1429B1ZB",
  "panNumber": "AABCS1429B"
}
```

**Provider Types:** `LOGISTICS_COMPANY`, `FLEET_OPERATOR`, `INDIVIDUAL_OWNER`

**Response 201:** Provider profile with `verificationStatus: PENDING`, `isActive: false`

---

### GET /api/v1/logistics-providers

Returns paginated list of logistics providers.

**Visibility rules:**
- **Non-admins:** Only `verificationStatus: VERIFIED, isActive: true` providers shown
- **Admins:** Can filter by any `verificationStatus`

**Query params:**
- `verificationStatus` — Admin only: `PENDING`, `VERIFIED`, `REJECTED`, `SUSPENDED`
- `serviceZone` — filter by zone name
- `search` — search by company name or owner name
- `page`, `limit`, `sort`, `order`

---

### PATCH /api/v1/admin/logistics-providers/:id/reject

**Request:**
```json
{ "reason": "GST certificate expired. Please resubmit." }
```

`reason` is required (min 10 chars) and is stored on the provider document.

---

### Document Types

Accepted for `POST /logistics-providers/me/documents`:
- `REGISTRATION_CERT`
- `GST_CERT`
- `PAN_CARD`
- `OTHER`

Max 5 documents per provider. Files: JPEG, PNG, WebP, PDF. Max 5MB each.

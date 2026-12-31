# AgriMove | PostgreSQL

[Overview](../README.md) · [Setup](SETUP.md) · [SQL migrations](../agrimove-backend/src/db/migrations)

## Provisioning

For a new local instance, create a database owned by the role configured in `.env`. The example uses the local `postgres` role. Use a dedicated role with appropriate privileges in shared environments.

```sh
createdb -U postgres agrimove
cd agrimove-backend
npm ci
# Configure .env before running the migration commands.
npm run db:status
npm run db:migrate
npm run db:status
```

The first migration installs `uuid-ossp`, `cube` and `earthdistance`. The PostgreSQL host must have those extensions available. If the application role cannot install extensions, have the database administrator provision them in the target database first.

The [runner](../agrimove-backend/src/db/migrate.js) sorts SQL files by full filename and records applied filenames in `schema_migrations`. The two files beginning with `020` and the two beginning with `021` are distinct migrations. Keep their names intact. Each pending migration runs in its own transaction. A failure rolls back that file. Earlier successful migrations remain applied.

On an existing instance, confirm the database name and owner, take a backup outside the working tree, inspect pending SQL and apply only after review. `db:status` initializes the migration ledger if missing. A read-only alternative for a provisioned database is

```sql
SELECT current_database(), current_user;
SELECT filename, applied_at FROM schema_migrations ORDER BY filename;
```

## Core relationships

```mermaid
erDiagram
    USERS ||--o{ FARMER_CROP_LISTINGS : publishes
    CROPS o|--o{ FARMER_CROP_LISTINGS : classifies
    USERS ||--o{ TRANSPORT_REQUESTS : requests
    CROPS ||--o{ TRANSPORT_REQUESTS : describes
    USERS ||--o| LOGISTICS_PROVIDERS : operates
    LOGISTICS_PROVIDERS ||--o{ VEHICLES : owns
    LOGISTICS_PROVIDERS ||--o{ DRIVERS : manages
    USERS ||--o| DRIVERS : identifies
    TRANSPORT_REQUESTS ||--o{ QUOTATIONS : receives
    TRANSPORT_REQUESTS ||--o{ BOOKINGS : references
    LOGISTICS_PROVIDERS ||--o{ BOOKINGS : serves
    BOOKINGS ||--o| TRIPS : dispatches
    VEHICLES ||--o{ TRIPS : carries
    DRIVERS o|--o{ TRIPS : drives
    TRIPS ||--o{ TRACKING_EVENTS : records
    TRIPS ||--o| INVOICES : bills
```

The diagram emphasizes the operational path. Authentication tokens, reviews, documents, audit logs and pricing configuration are omitted for clarity.

| Domain | Important distinctions |
| --- | --- |
| Produce | `crops` stores catalog attributes. `farmer_crop_listings` stores a farmer's lot, harvest date, kg and asking price per kg. |
| Shipping | `transport_requests` stores pickup, destination, deadline and tonnes. A listing and a request have independent lifecycles. |
| Fleet | A provider's `user_id` identifies its owner. `drivers.id` is a profile identifier. `vehicles.assigned_driver_id` and `drivers.assigned_vehicle_id` identify the paired assets. |
| Booking | `farmer_id` represents the requesting party in the transport workflow, which can include a farmer or agent. `provider_id` identifies the provider profile. |
| Trip | Broad status and detailed workflow stage are separate. A partial unique index prevents two nonterminal trips using the same vehicle. |
| Billing | `invoices` links the trip to charges and payment status. `pricing_config` holds configurable pricing values. |

## Lifecycle

| Record | Typical successful path |
| --- | --- |
| Listing | `AVAILABLE` → `BOOKED` → `SOLD` |
| Transport request | `DRAFT` → `OPEN` → optional `MATCHED` → `BOOKED` → `IN_TRANSIT` → `DELIVERED` |
| Booking | `PENDING` → `CONFIRMED` → `COMPLETED` |
| Trip | `ASSIGNED` → `ACCEPTED` → `IN_PROGRESS` → `DELIVERED` |
| Invoice | `DRAFT` → `ISSUED` → `PAID`, with overdue and dispute states where applicable |

The [workflow stage mapping](../agrimove-backend/src/constants/tripWorkflow.constants.js) refines trip status into pickup, transit, arrival and completion steps. New deliveries record driver proof in the same transaction. Historical confirmation fields remain available.

## Demo readiness

The following read-only checks cover identities and reference data used by the two targeted seeds. A prepared database has the demo Farmer plus five supporting farmers, an active Agent with a verified provider, and the referenced crop names. Ragi can be added by the Farmer seed. Check that Sugarcane and Cotton are present before running it. The core catalog migration contains only a subset.

```sql
SELECT role, status, count(*) AS accounts
FROM users
WHERE NOT is_deleted AND role = 'FARMER'
  AND phone IN ('9000000002','9845110001','9845110002',
                '9845110003','9845110004','9845110005')
GROUP BY role, status;

SELECT u.role, u.status, p.company_name, p.verification_status, p.is_active
FROM users u LEFT JOIN logistics_providers p ON p.user_id = u.id
WHERE u.email IN ('farmer@agrimove.example','agent@agrimove.example')
  AND NOT u.is_deleted;

SELECT name FROM crops WHERE is_active AND name IN
  ('Rice (Paddy)','Wheat','Maize (Corn)','Tomato','Onion',
   'Potato','Sugarcane','Banana','Cotton','Ragi')
ORDER BY name;
```

## Verify the Karnataka batch

```sql
SELECT r.crop_name, r.pickup_city, r.destination_city,
       r.quantity_tonnes * 1000 AS kg, b.agreed_cost AS freight_inr,
       b.status AS booking, t.status AS trip, i.status AS invoice
FROM bookings b
JOIN transport_requests r ON r.id = b.request_id
LEFT JOIN trips t ON t.id = b.trip_id
LEFT JOIN invoices i ON i.trip_id = t.id
WHERE b.pricing_breakdown->>'run' = 'Karnataka demo'
ORDER BY r.crop_name;
```

Expect seven rows after a successful seed. A booking awaiting dispatch has no trip or invoice yet. Tracking is one-to-many, so joining raw events before summing freight would count a charge once per event.

# AgriMove – Dynamic Agricultural Logistics and Adaptive Transport System for Volatile Markets

![Flutter](https://img.shields.io/badge/Flutter-02569B?logo=flutter&logoColor=white)
![Dart](https://img.shields.io/badge/Dart-0175C2?logo=dart&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22%2B-417E38?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-222222?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-171717?logo=socketdotio&logoColor=white)

AgriMove coordinates produce shipments from farms to receiving markets. A Flutter client connects four role-specific dashboards to an Express API and PostgreSQL. The academic demonstration uses Karnataka routes, crop varieties and illustrative freight charges in Indian rupees.

[Local setup](docs/SETUP.md) · [Architecture](docs/ARCHITECTURE.md) · [API reference](docs/API.md) · [Database](docs/DATABASE.md) · [Screenshots](#application-screenshots) · [Repository notes](docs/REPOSITORY.md)

## Problem and approach

A farmer with 500 kg of tomatoes in Kolar needs a vehicle that can reach Bengaluru before the delivery deadline. The nearest vehicle may already be reserved. A cheaper one may have too little capacity. A breakdown after pickup can leave the farmer without a reliable arrival estimate.

AgriMove records the load, route and deadline together. It ranks transport options, lets an authorized agent confirm and dispatch a suitable fleet pair, and keeps a history of movement and incidents. The booking preserves the agreed freight charge so that both the delivery and its invoice can be reviewed later.

## What to explore

| Capability | How it works |
| --- | --- |
| Crop marketplace | Farmers publish harvest dates, pickup locations, available kilograms and asking prices. Listing value is quantity × price per kg. |
| Vehicle matching | Compare nearest, cheapest and weighted recommendations. Agent dispatch checks payload, availability, driver eligibility and refrigeration requirements. |
| Adaptive pricing | Freight estimates use distance, vehicle rates, load weight and a configurable tariff. An agreed booking price and invoice are distinct from the estimate. |
| Shipment operations | Record pickup and delivery milestones, inspect tracking history, report delays or breakdowns and assign a replacement. |
| Financial review | Inspect invoice status and compare earned freight on completed trips with payments received. |

## Five dashboards

| Dashboard | Responsibilities |
| --- | --- |
| **Farmer** | List produce, request transport, book a vehicle and follow the shipment. |
| **Agent** | Review bookings for a verified provider, dispatch drivers, monitor exceptions and review invoices. |
| **Driver** | View assigned trips, report progress and record delivery. |
| **Admin** | Review users, platform activity, transport records and system configuration. |

The backend also recognizes `LOGISTICS_PROVIDER` and `SUPER_ADMIN`. A provider profile links fleet assets to an authorized account. The Flutter client maps these existing account types to Agent and Admin.

## System architecture

```mermaid
flowchart LR
    UI["Flutter dashboards"] -->|HTTP /api/v1| API["Express router"]
    API --> Guard["JWT, role and ownership checks"]
    Guard --> Ops["Bookings, trips and invoices"]
    Guard --> Match["Matching and pricing"]
    Ops --> DB[("PostgreSQL")]
    Match --> DB
    Match -->|Road quote| Routes["Google Routes API"]
    Ops --> Events["Socket.IO events"]
    Events --> Clients["Subscribed clients"]
    Ops -. Optional alerts .-> FCM["Firebase Cloud Messaging"]
```

The [architecture guide](docs/ARCHITECTURE.md) explains scoring, dispatch safeguards and the difference between an estimated arrival and a delivery deadline.

## Agricultural transportation workflow

1. **List the harvest.** The farmer records the crop, quantity, price, harvest date and pickup point.
2. **Request transport.** The requester specifies the destination, pickup time, delivery deadline and load in tonnes.
3. **Compare options.** Review the fare estimate, vehicle recommendations and available quotations.
4. **Book and confirm.** A booking reserves a vehicle. The assigned provider or authorized agent confirms or rejects it.
5. **Dispatch.** The agent selects an eligible vehicle and driver. A trip links the booking, request, fleet and requester.
6. **Track and respond.** The driver updates milestones. The agent can record incidents and reassign a shipment while retaining its history.
7. **Deliver and invoice.** At the destination, only the assigned driver can submit the delivered weight, proof URL and remarks. PostgreSQL records completion time, closes the booking, releases the fleet and issues one invoice for a priced booking.

## Run locally

Use Node.js 22+, PostgreSQL with the required extensions, Flutter 3.44+ and Dart 3.13+ for the checked-in dependency locks. The commands below assume a new local development database. See [setup and troubleshooting](docs/SETUP.md) before using an existing database.

**Terminal 1 — backend** (PowerShell, from the repository root)

```powershell
cd agrimove-backend
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Edit .env with local database, JWT and SMTP settings before continuing.
# Only for a new installation, create the configured database first.
npm run db:migrate
npm run db:status
npm start
```

Check [API health](http://127.0.0.1:5000/health). The API base is `http://127.0.0.1:5000/api/v1`.

**Terminal 2 — Flutter**

```powershell
cd agrimove_frontend
flutter pub get
flutter run -d chrome --web-port=53842
```

### Android and API configuration

From `agrimove_frontend`, connect a USB debugging device and run the following commands. Use the device ID printed by Flutter.

```powershell
flutter devices
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:5000 tcp:5000
flutter run -d <device-id> --dart-define=API_BASE_URL=http://127.0.0.1:5000/api/v1
```

For a LAN connection, replace 127.0.0.1 with your development computer's reachable IP. Chrome accepts the same build flag. Keep the API prefix `/api/v1`.

### Four-role demo

Use a separate local `agrimove_demo` database. Create it once if missing. From `agrimove-backend` in a separate PowerShell terminal run

```powershell
$env:PG_DATABASE='agrimove_demo'
node src/db/migrate.js
node scripts/seed_four_roles.js
npm start
```

The seed is transactional and repeatable. It creates an Admin (9000000001), Farmer (9000000002), Agent (9000000003), Driver (9000000004) and relief driver (9000000006) with two 3-tonne trucks. The four one-tap presets use `Password123!` for local demonstrations. Never use these credentials in production. New registrations require a mobile number and email verification code.

1. As Farmer, list 500 kg of Tomato at Kolar, open Request Freight and select the flatbed truck option. Choose a matching truck for direct booking or leave the request open for quotations.
2. As Agent, open Shipment records via the folder icon. Choose Transport requests and send a price and schedule. As Farmer, open Quotations and accept to confirm the booking.
3. As Agent, select Dispatch Console and pair the load with Suresh Kumar. Use Active Shipments to record delays or reassign to a spare pair.
4. As Driver, open the assignment and confirm each pickup, collection, transit and arrival milestone. Log Checkpoint accepts coordinates, breakdowns and delays. Supply the delivered kg, a link to proof and any remarks at handover.
5. Check Invoices as Farmer, Agent and Admin. Admin also has account access, driver verification, audit history, disruptions and pricing controls. Operational roles can be assigned only before linked work or profiles exist.

### Live screen verification

Use a dedicated instance with the demo database and `$env:PORT='5321'` set before startup. From the Flutter directory run

```powershell
flutter test --dart-define=API_BASE_URL=http://127.0.0.1:5321/api/v1 test/live/workflow.dart
```

This test creates real demonstration records. Jest uses a separate disposable test database and truncates its fixture tables. Keep both separate from the original database.

## Repository layout

```text
.
├── agrimove_frontend/
│   ├── lib/
│   │   ├── main.dart             App entry and role routing
│   │   ├── screens/              Dashboards, registration and tracking
│   │   ├── models/               API response models
│   │   ├── services/             Authentication and HTTP calls
│   │   ├── theme/                Visual design tokens
│   │   └── widgets/              Shared components
│   └── test/                     Flutter widget and model tests
├── agrimove-backend/
│   ├── server.js                 HTTP and socket startup
│   ├── src/
│   │   ├── modules/              Domain routes, controllers and services
│   │   ├── db/                   SQL migrations and repositories
│   │   ├── middlewares/          Authentication and request checks
│   │   └── services/             Pricing and route distance
│   ├── scripts/                  Demo seeds and verification utilities
│   └── tests/                    Jest unit, integration and security tests
└── docs/                         Setup, architecture, API, database and captures
```

## API and tests

Start with [API examples](docs/API.md) for authentication, quotes, dispatch and tracking. See [database setup](docs/DATABASE.md) for migration order, relationships and read-only checks.

| Working directory | Command | Purpose |
| --- | --- | --- |
| `agrimove_frontend` | `flutter analyze` | Static analysis |
| `agrimove_frontend` | `flutter test` | Flutter test suite |
| `agrimove-backend` | `npm run test:unit` | Jest unit tests |
| `agrimove-backend` | `npm run test:int` and `npm run test:sec` | Integration and security tests against an isolated test environment |

See [the four-role verification report](docs/FOUR_ROLE_VERIFICATION.md) for the tested paths and limitations.

## Future enhancements

- Evaluate matching against measured pickup distances, spoilage risk and on-time delivery.
- Compare route-based ETAs with actual arrivals and show uncertainty when location updates are stale.
- Add offline driver updates with reconciliation after connectivity returns.
- Expand physical-device test coverage.

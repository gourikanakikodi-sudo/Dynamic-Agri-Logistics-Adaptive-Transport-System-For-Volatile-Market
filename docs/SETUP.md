# AgriMove | Local setup

[Overview](../README.md) · [Database](DATABASE.md) · [API](API.md)

## Prerequisites

- Git, Node.js 22 or newer and npm. The backend manifest declares Node 18+, but the installed Firebase Admin dependency requires Node 22+.
- PostgreSQL, its command-line tools and access to `uuid-ossp`, `cube` and `earthdistance`. Install the matching contributed extensions if your distribution packages them separately.
- Flutter and Chrome. The frontend lockfile specifies Flutter 3.44+ and Dart 3.13+. Check the local toolchain with `flutter doctor` and `flutter devices`.

```sh
git clone https://github.com/gourikanakikodi-sudo/Dynamic-Agri-Logistics-Adaptive-Transport-System-For-Volatile-Market.git
cd Dynamic-Agri-Logistics-Adaptive-Transport-System-For-Volatile-Market
cd agrimove-backend
npm ci
```

## Configure the API

Copy [the backend template](../agrimove-backend/.env.example) to `agrimove-backend/.env` only if that file does not already exist. In PowerShell, use `if (!(Test-Path .env)) { Copy-Item .env.example .env }`. On a POSIX shell, use `test -f .env || cp .env.example .env`.

| Setting | Local configuration |
| --- | --- |
| `PG_*` | Use the database owner's credentials. To use `DATABASE_URL`, remove `PG_HOST` because individual settings take precedence. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Supply different random values of at least 32 characters each. Run the generator below twice. |
| `SMTP_USER`, `SMTP_PASS` | Both are required at startup. Configure a test mailbox or an authenticated local mail sink to receive verification messages. |
| `CLIENT_URL`, `ADDITIONAL_ORIGINS` | Match the Flutter web origin, including the port. Separate additional origins with commas. |
| `GOOGLE_MAPS_API_KEY` | Required by the road-distance quote endpoint. Keep the Routes API key on the server. |
| `FIREBASE_SERVICE_ACCOUNT_KEY`, `CLOUDINARY_*` | Set only for push notifications or hosted uploads. Use single-line service-account JSON for Firebase. |

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Keep local secrets out of source control, screenshots and bug reports. Never deploy the built-in demo credentials to a public environment.

## Database and backend

For a fresh database, use `createdb -U postgres agrimove` or create it in pgAdmin. If using another owner, align `PG_USER` and grant the privileges described in [DATABASE.md](DATABASE.md). Skip creation for an existing database and back it up before applying pending migrations.

```sh
npm run db:status
npm run db:migrate
npm run db:status
npm start
```

Use `npm run dev` for automatic restarts during development. Verify `GET http://127.0.0.1:5000/health` returns a healthy service. A healthy HTTP process alone does not establish that a selected role has demo records.

For a new environment requiring an admin, set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FULL_NAME` and `ADMIN_PHONE`, then run `npm run seed:admin`. This command can update an existing account with the same email. Skip it on a prepared installation unless that change is intended.

## Flutter client

In a second terminal, from the repository root, run

```sh
cd agrimove_frontend
flutter pub get
flutter run -d chrome --web-port=53842
```

[ApiService](../agrimove_frontend/lib/services/api_service.dart) targets `127.0.0.1:5000` for the web client and `10.0.2.2:5000` for the Android emulator. Physical devices need a reachable host. The documented demonstration uses Chrome.

## Demo data

**Fresh installation.** Migrations create a core crop catalog. Use **Register Here** with an accessible email and complete verification. The backend requires an email on registration. An Agent needs an active, verified provider profile before the dispatch console can load. Registration alone does not configure a fleet.

**Prepared installation.** The two commands below extend existing project data on a local PostgreSQL database named `agrimove`. They are not a complete bootstrap for a blank database. Check the [read-only prerequisites](DATABASE.md#demo-readiness) first.

```sh
node scripts/seed_demo_data.js --farmer-listings
node scripts/seed_project_demo.js
```

1. The listings mode requires the existing active demo Farmer. It adds Ragi to the catalog if absent, then checks ten available listings. Preserve the flag. Running the script without it enters a broader stakeholder seed that can update accounts and write local credential files.
2. The project seed expects the demo Agent, its verified provider, the demo Farmer, additional farmer accounts and all seven crops. The prepared fleet already includes one driver and vehicle. Five more pairs bring it to six.
3. The initial Karnataka batch contains seven requests, seven bookings, six trips and six invoices. Three active trips have draft invoices. The delivered loads have one paid, one issued and one overdue invoice. The remaining request starts pending. Later actions change these states.
4. Rerunning a complete batch skips insertion. A partial batch requires investigation. Do not reset the database to repair it.

**Login.** Select **Farmer**, **Agent**, **Driver** or **Admin** on the login screen. The preset fills the mobile number and masked password. Press **Sign In to AgriMove**. The selector does not create users. For a new database, replace the preset values with your registered credentials. Sign out to change roles.

## Testing

The targeted Flutter checks run from `agrimove_frontend`.

```sh
flutter analyze --no-pub
flutter test --no-pub test/agent_operations_test.dart test/agent_dashboard_flow_test.dart test/backend_model_compatibility_test.dart
```

On 18 December 2026, analysis reported no issues and all eight targeted tests passed. A separate run used an authenticated Agent response snapshot to exercise tab navigation, search, revenue and tracking history. The snapshot is not shipped.

Run `flutter test` for the wider client suite. In `agrimove-backend`, use `npm run lint`, `npm run test:unit`, `npm run test:int` and `npm run test:sec`. Inspect [Jest configuration](../agrimove-backend/jest.config.js) and test setup first. Use an isolated test database with disposable data. Full suite results have not been established here.

On the prepared local demo, `node scripts/verify_agent_demo.js` exercises dispatch in a rollback-only transaction. The initial verification covered role and ownership rejection, confirmation, capacity, duplicate dispatch, delay, breakdown, reassignment and delivery. After assignment, the verifier follows a shorter path and needs an eligible spare pair. It assumes the demo's baseline counts.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Startup exits immediately | Required SMTP values, two distinct JWT secrets and PostgreSQL configuration. |
| Login succeeds but Agent operations return 403 | Account role, provider ownership, verification and active status. |
| No eligible vehicle | Payload, refrigeration, unexpired driver licence, paired fleet records and existing reservations. |
| Fare quote returns 400 | Positive numeric tonnes, supported vehicle type, routable addresses and Routes API configuration. |
| Flutter cannot reach the API | Confirm port 5000, the backend health response and the exact allowed web origin. |

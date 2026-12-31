# Four-role workflow verification

30 December 2026 | Local AgriMove repository | Backup branch `backup/pre-four-role-20261230` at `f4c6e06`

## Migration and data preservation

The original `agrimove` database was migrated in place. There are 32 applied migrations and none pending. Counts before and after were identical.

| Table | Before | After |
|---|---:|---:|
| users | 238 | 238 |
| farmer_crop_listings | 16 | 16 |
| transport_requests | 22 | 22 |
| bookings | 17 | 17 |
| trips | 16 | 16 |
| invoices | 13 | 13 |

Migration 027 adds delivered kilograms. Migration 028 links requests to listings and quotations to vehicles, and prevents a driver from having two live trips. Migration 029 supplies the pricing columns missing on fresh installations. Migration 030 reserves stock on submission and updates it on cancellation, expiry or delivery. Existing unlinked records remain readable.

The Receiver dashboard, receipt form, navigation, registration option, login preset, dashboard counts, role permissions and confirmation endpoint were removed. Historical confirmation data and the old PostgreSQL enum label remain. The six existing BUYER accounts were left intact and excluded from active authentication, account management and role statistics. No existing identity was converted into a farmer or given additional permissions.

## Evidence

All 118 backend tests passed across 14 Jest suites, including the retired-account regression test.

- The four existing demo mobile logins returned HTTP 200 against the original database. Login updates normal session records and login counters.
- The live Flutter test used the real login, produce, freight, quotation, dispatch, driver and invoice screens with Express on loopback and PostgreSQL `agrimove_demo`. It published 500 kg of tomatoes, requested freight from Kolar to Bengaluru, displayed vehicle estimates, accepted a scheduled INR 2,400 quotation, assigned a driver, advanced all pickup and delivery milestones, recorded a Hoskote GPS checkpoint and submitted proof, 498 kg and remarks. The final run passed in 44 seconds.
- PostgreSQL showed DELIVERED for the request and trip, COMPLETED for the booking, AVAILABLE for both fleet records and ISSUED for the INR 2,400 invoice. The Farmer, Agent and Admin invoice screens displayed invoice records. The test uses a sample proof URL and manually entered GPS coordinates.
- The isolated Jest database `agrimove_four_test_1230` exercised migrations, repeated seeding, authorization, quotation acceptance, separate direct booking, capacity checks, delay, breakdown and reassignment. The former driver could no longer deliver. An excessive weight rolled back the driver release. Racing completions produced one success, one conflict, one invoice and one trip count increment.
- Flutter analysis found no issues. All 71 standard tests passed, including layouts at 320, 768 and 1366 pixels. The separate live test passed. The web build succeeded in `agrimove_frontend/build/web`.

## Verification boundaries

The Flutter test renderer supplied a local map cache path. The app used real HTTP and PostgreSQL. A physical Android device was unavailable to ADB. A Chrome browser session, device GPS hardware, external email and push delivery, and photo hosting were not verified. Delivery proof accepts a URL. A priced delivery issues an invoice with a 14-day due date. Payment remains a separate action. Historical unpriced deliveries require manual billing.

Disruption and reassignment were exercised through the API and database. No claim is made that every optional UI control or historical verification script was tested. The legacy provider and super-admin database roles remain for compatibility. The live screen test creates demo records. Keep the demo database and the disposable Jest database separate from the original database.

See [README](../README.md) for startup and device commands.

## Changed files compared with the backup

| Change | File |
|---|---|
| Updated | `README.md` |
| Updated | `agrimove-backend/README.md` |
| Updated | `agrimove-backend/docs/POSTMAN_TESTING.md` |
| Updated | `agrimove-backend/docs/SECURITY.md` |
| Updated | `agrimove-backend/docs/SPRINT_4.md` |
| Updated | `agrimove-backend/docs/api/AUTH_API.md` |
| Updated | `agrimove-backend/scripts/seed_demo_data.js` |
| Added | `agrimove-backend/scripts/seed_four_roles.js` |
| Updated | `agrimove-backend/scripts/verify-step-5d.js` |
| Updated | `agrimove-backend/src/constants/invoiceStatus.constants.js` |
| Updated | `agrimove-backend/src/constants/roles.constants.js` |
| Added | `agrimove-backend/src/db/migrations/027_delivery_weight.sql` |
| Added | `agrimove-backend/src/db/migrations/028_shipment_links.sql` |
| Added | `agrimove-backend/src/db/migrations/029_booking_prices.sql` |
| Added | `agrimove-backend/src/db/migrations/030_reserve_listings.sql` |
| Updated | `agrimove-backend/src/db/repositories/booking.repository.js` |
| Updated | `agrimove-backend/src/db/repositories/crop_listing.repository.js` |
| Updated | `agrimove-backend/src/db/repositories/quotation.repository.js` |
| Updated | `agrimove-backend/src/db/repositories/transport_request.repository.js` |
| Updated | `agrimove-backend/src/db/repositories/trip.repository.js` |
| Updated | `agrimove-backend/src/db/repositories/user.repository.js` |
| Updated | `agrimove-backend/src/middlewares/authorize.middleware.js` |
| Updated | `agrimove-backend/src/modules/analytics/analytics.service.js` |
| Updated | `agrimove-backend/src/modules/bookings/agentOperations.js` |
| Updated | `agrimove-backend/src/modules/bookings/booking.routes.js` |
| Updated | `agrimove-backend/src/modules/bookings/booking.service.js` |
| Updated | `agrimove-backend/src/modules/drivers/driver.controller.js` |
| Updated | `agrimove-backend/src/modules/drivers/driver.routes.js` |
| Updated | `agrimove-backend/src/modules/drivers/driver.service.js` |
| Updated | `agrimove-backend/src/modules/evaluation/evaluation.routes.js` |
| Updated | `agrimove-backend/src/modules/invoices/invoice.routes.js` |
| Updated | `agrimove-backend/src/modules/invoices/invoice.service.js` |
| Updated | `agrimove-backend/src/modules/quotations/quotation.routes.js` |
| Updated | `agrimove-backend/src/modules/quotations/quotation.service.js` |
| Updated | `agrimove-backend/src/modules/reviews/review.model.js` |
| Updated | `agrimove-backend/src/modules/tracking/tracking.service.js` |
| Updated | `agrimove-backend/src/modules/transportRequests/transportRequest.routes.js` |
| Updated | `agrimove-backend/src/modules/transportRequests/transportRequest.service.js` |
| Updated | `agrimove-backend/src/modules/transportRequests/transportRequest.validator.js` |
| Added | `agrimove-backend/src/modules/trips/completeDelivery.js` |
| Updated | `agrimove-backend/src/modules/trips/trip.controller.js` |
| Updated | `agrimove-backend/src/modules/trips/trip.model.js` |
| Updated | `agrimove-backend/src/modules/trips/trip.routes.js` |
| Updated | `agrimove-backend/src/modules/trips/trip.service.js` |
| Updated | `agrimove-backend/src/modules/trips/trip.validator.js` |
| Updated | `agrimove-backend/src/modules/users/user.controller.js` |
| Updated | `agrimove-backend/src/modules/users/user.routes.js` |
| Updated | `agrimove-backend/src/modules/vehicles/vehicle.routes.js` |
| Updated | `agrimove-backend/src/modules/vehicles/vehicle.service.js` |
| Updated | `agrimove-backend/src/utils/sendEmail.js` |
| Updated | `agrimove-backend/src/utils/testAuthFlow.js` |
| Updated | `agrimove-backend/test-geojson.js` |
| Added | `agrimove-backend/tests/integration/fourRoleDelivery.test.js` |
| Removed | `agrimove-backend/tests/integration/receiverDelivery.test.js` |
| Updated | `agrimove-backend/verify-step-5d.js` |
| Updated | `agrimove_frontend/android/app/src/debug/AndroidManifest.xml` |
| Updated | `agrimove_frontend/android/app/src/main/AndroidManifest.xml` |
| Updated | `agrimove_frontend/lib/main.dart` |
| Updated | `agrimove_frontend/lib/models/trip.dart` |
| Updated | `agrimove_frontend/lib/models/user.dart` |
| Updated | `agrimove_frontend/lib/screens/admin_dashboard.dart` |
| Updated | `agrimove_frontend/lib/screens/agent_dashboard.dart` |
| Removed | `agrimove_frontend/lib/screens/delivery_confirmation_modal.dart` |
| Updated | `agrimove_frontend/lib/screens/farmer_dashboard.dart` |
| Updated | `agrimove_frontend/lib/screens/login_screen.dart` |
| Removed | `agrimove_frontend/lib/screens/receiver_dashboard.dart` |
| Updated | `agrimove_frontend/lib/screens/register_screen.dart` |
| Updated | `agrimove_frontend/lib/screens/trip_detail_screen.dart` |
| Updated | `agrimove_frontend/lib/services/api_service.dart` |
| Added | `agrimove_frontend/lib/widgets/shipment_records.dart` |
| Updated | `agrimove_frontend/lib/widgets/status_badge.dart` |
| Updated | `agrimove_frontend/test/auth_screens_test.dart` |
| Updated | `agrimove_frontend/test/backend_model_compatibility_test.dart` |
| Removed | `agrimove_frontend/test/delivery_confirmation_test.dart` |
| Added | `agrimove_frontend/test/live/workflow.dart` |
| Removed | `agrimove_frontend/test/receiver_dashboard_test.dart` |
| Removed | `agrimove_frontend/test/receiver_receipt_test.dart` |
| Updated | `agrimove_frontend/test/responsive_screens_test.dart` |
| Updated | `agrimove_frontend/test/widget_test.dart` |
| Updated | `docs/API.md` |
| Updated | `docs/ARCHITECTURE.md` |
| Updated | `docs/DATABASE.md` |
| Updated | `docs/SETUP.md` |
| Added | `docs/FOUR_ROLE_VERIFICATION.md` |

# AgriMove | HTTP API

[Overview](../README.md) · [Setup](SETUP.md) · [Route registry](../agrimove-backend/src/routes/index.js)

The local base URL is `http://127.0.0.1:5000/api/v1`. Paths below are relative to that base except for the health check. Use JSON request bodies and `Authorization: Bearer <access-token>` on protected routes. Replace identifiers such as `:id` with UUIDs. Use HTTPS outside local development.

## Session and health

```sh
curl http://127.0.0.1:5000/health
```

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/auth/register` | Submit `fullName`, `email`, `phone`, `password` and a registerable `role`. |
| POST | `/auth/verify-email` | Complete email verification. |
| POST | `/auth/login` | Supply a password and exactly one of phone or email. |
| POST | `/auth/refresh` | Refresh an existing session. |
| GET | `/auth/me` | Read the current authenticated account. |
| POST | `/auth/logout` | End the session. |

Example login body, with placeholders to replace locally

```json
{
  "email": "your-account@example.com",
  "password": "<local-password>"
}
```

The Flutter client reads `data.user` and `data.accessToken` on sign-in. List responses may nest the array under `data.data` alongside pagination. Inspect the response shape before deserializing. Keep tokens out of logs and version control.

## Produce, matching and booking

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/crops` | Read the crop catalog. |
| GET, POST | `/crops/listings` | List visible produce or publish a Farmer listing. |
| PATCH, DELETE | `/crops/listings/:id` | Change or remove an authorized listing. |
| POST | `/transport-requests/quote` | Estimate freight using road distance and tariff rules. |
| GET, POST | `/transport-requests` | List visible requests or create a request. |
| GET, PATCH | `/transport-requests/:id` | Inspect or edit a request where permitted. |
| POST | `/transport-requests/:id/submit` | Submit a request for matching. |
| GET | `/matching/requests/:requestId?mode=MULTIFACTOR` | Rank candidates for a request owned by the caller or accessible to an admin. Also accepts `NEAREST` and `CHEAPEST`. Multifactor results may be persisted. |
| GET, POST | `/bookings` | List authorized bookings or reserve a vehicle using `requestId` and `vehicleId`. |
| POST | `/bookings/:id/confirm`, `/bookings/:id/reject`, `/bookings/:id/cancel` | Apply a permitted booking transition. Rejection and cancellation accept an optional `reason`. |

Example quote body for 500 kg of produce

```json
{
  "quantityTonnes": 0.5,
  "preferredVehicleType": "PICKUP_VAN",
  "pickupLocation": {"address": "Kolar APMC, Karnataka", "coordinates": [78.129, 13.136]},
  "destination": {"address": "Yeshwanthpur APMC, Bengaluru", "coordinates": [77.55, 13.023]}
}
```

For request creation, supply the Farmer's available `cropListingId`, matching catalogue `cropId`, `requestedPickupTime` and a later `deliveryDeadline`. Use ISO 8601 timestamps with a timezone. Coordinate arrays are **longitude, latitude**. See the [request validator](../agrimove-backend/src/modules/transportRequests/transportRequest.validator.js) for accepted fields.

## Agent operations

`GET /bookings/operations` returns `data.bookings` and `data.vehicles` for the verified Agent's provider. Booking rows include route, load, driver and vehicle identifiers, eligible options, tracking history, ETA and available invoice fields. The Flutter client filters the Karnataka batch by its `run` label.

`POST /bookings/:id/operations` accepts one of the following action bodies. Obtain IDs from the current authorized response. Use a driver **profile ID**, not the driver's user ID.

| Action | Required input for the console |
| --- | --- |
| `dispatch` | Confirmed booking, `driverId` and the selected `vehicleId` |
| `reassign` | Current `tripId`, replacement `driverId` and `vehicleId` |
| `delay` | Current `tripId`, `notes` and integer `minutes` from 1 to 1440 |
| `breakdown` | Current `tripId` and `notes` |

```json
{
  "action": "delay",
  "tripId": "<current-trip-uuid>",
  "minutes": 35,
  "notes": "Traffic diversion near Kittur"
}
```

These actions change the shipment. Success returns `data.tripId`. Refresh after a conflict to obtain current assignments. Incident notes are limited to 300 characters.

## Trips, tracking and finance

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/providers/me/drivers`, `/providers/me/vehicles` | Inspect the caller's authorized fleet. |
| POST | `/trips/from-booking/:bookingId` | Create a trip for an eligible confirmed booking. |
| GET | `/trips`, `/trips/:id` | List visible trips or inspect one. |
| PATCH | `/trips/:id/status` | Send `status` and optionally `workflowStage` and `notes`. Transition order is enforced. |
| POST | `/tracking` | Append an event with the required stakeholder permission. |
| GET | `/tracking/trip/:tripId`, `/tracking/trip/:tripId/latest` | Read authorized event history or the latest update. |
| PATCH | `/trips/:id/status` | From AT_DELIVERY, the assigned driver sends DELIVERED for both status and workflowStage, plus deliveredQuantityKg, proofUrl and optional notes. |
| GET, POST | `/invoices` | List visible invoices or create one as an authorized provider or administrator. |
| GET | `/invoices/:id` | Read an authorized invoice. |
| PATCH | `/invoices/:id/status` | Request an allowed invoice transition. |
| GET | `/admin/analytics/summary` | Read platform metrics as an administrator. |

## Handling failures

| HTTP status | Client response |
| --- | --- |
| 400 or 422 | Check the request body, units and allowed lifecycle transition. |
| 401 | Refresh the session or sign in again. |
| 403 | Check role, provider verification and ownership. |
| 404 | Check the UUID and whether the record belongs to the visible fleet. |
| 409 | Refresh availability before retrying an assignment. |
| 429 | Wait for the rate-limit window before retrying. |

The [module routes and validators](../agrimove-backend/src/modules) define the complete contract. This guide covers the main demonstration workflow.

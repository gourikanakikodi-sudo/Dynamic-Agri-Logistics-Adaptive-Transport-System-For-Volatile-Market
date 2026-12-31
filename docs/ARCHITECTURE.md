# AgriMove | Architecture and design decisions

[Overview](../README.md) · [API](API.md) · [Data model](DATABASE.md)

## Components and trust boundaries

The Flutter app selects a dashboard from the signed-in user role. [AuthService](../agrimove_frontend/lib/services/auth_service.dart) manages client session state. [ApiService](../agrimove_frontend/lib/services/api_service.dart) handles HTTP calls, response envelopes and role translation.

[Express](../agrimove-backend/src/app.js) mounts the [versioned router](../agrimove-backend/src/routes/index.js). Middleware authenticates the token and applies route permissions. Services perform record-level checks before reading or changing a shipment. Repositories and selected transactional services use the PostgreSQL pool.

```mermaid
sequenceDiagram
    actor F as Requester
    participant API as Express API
    participant DB as PostgreSQL
    actor A as Agent
    actor D as Driver
    F->>API: Submit crop, route, weight and deadline
    API->>DB: Read eligible vehicles and pricing inputs
    API-->>F: Ranked options and fare information
    F->>API: Book a vehicle
    API->>DB: Reserve vehicle and store pending booking
    A->>API: Confirm booking and select pair
    API->>DB: Lock records and recheck eligibility
    alt Pair available
        API->>DB: Commit assignment and tracking event
        D->>API: Report milestones and delivery
        API->>DB: Store progress and release fleet on delivery
        API->>DB: Issue invoice for priced booking in same transaction
    else Pair no longer eligible
        API-->>A: Reject stale assignment and request refresh
    end
```

## Vehicle selection

Two related decisions occur at different times.

**Request matching.** The [matching service](../agrimove-backend/src/modules/matching/matching.service.js) filters candidates for capacity and deadline feasibility. It supports nearest, cheapest and multifactor modes. The weighted score combines capacity, estimated cost, rating, reliability, perishability, deadline and proximity. [Configuration](../agrimove-backend/src/modules/matching/matching.config.js) changes the weights by perishability. The initial capacity threshold is 80% of the requested load, so a recommendation alone cannot establish dispatch eligibility.

**Agent dispatch.** [Agent operations](../agrimove-backend/src/modules/bookings/agentOperations.js) restrict candidates to the verified provider's paired vehicles and drivers. They enforce full payload capacity, required refrigeration, licence validity, driver availability and reservation checks. Eligible pairs are ranked using normalized capacity, proximity and perishability weights. A recommendation is advisory. Dispatch rechecks eligibility under database locks before committing.

For example, a 1,500 kg pickup cannot carry the 2,000 kg paddy load. A 2,300 kg mini truck can qualify if its paired driver is eligible and the vehicle is free. A closer truck may still be excluded by an existing trip.

## Adaptive pricing

The [quote service](../agrimove-backend/src/modules/transportRequests/transportRequest.service.js) asks Google Routes for road distance. [Fare calculation](../agrimove-backend/src/services/pricingService.js) uses

```text
distance charge = distance in km × rate per km per tonne × load in tonnes
estimated freight = ₹100 + distance charge
```

A positive `BASE_TRANSPORT_TARIFF_PER_KM` in `pricing_config` overrides the vehicle-type rate. The Agent recommendation estimate instead approximates route distance from the great-circle distance multiplied by 1.25. The quote, agreed charge and final invoice can differ. The demo records store illustrative base prices and multipliers. There is no live commodity-price feed in this calculation.

## Tracking and recovery

The driver workflow progresses from assignment through pickup, transit, arrival and delivery. A tracking event can contain a timestamp, location, event type, notes and the reporting user. The backend emits selected Socket.IO events. The Agent console refreshes operational data every 30 seconds and supports a manual refresh.

Arrival estimates use the latest recorded coordinates, approximate remaining distance and the configured average speed. Without coordinates the deadline is used as a fallback. A recorded delay adjusts the estimate. Old updates can produce stale ETAs.

A breakdown puts the affected vehicle into maintenance. Reassignment updates the existing trip and booking, releases the previous driver, binds an eligible replacement pair and records the change. The original tracking timeline remains attached to the trip.

## Authorization and accounting

- A requester can access their own shipments. A driver is checked against the assigned driver profile.
- Agent operations require an active, verified provider belonging to the authenticated Agent. A profile UUID and a user UUID identify different records.
- An Agent may inspect invoices linked to their own bookings. Invoice creation and status transitions have independent server-side permissions.
- The dashboard sums agreed freight on delivered loads, falling back to estimated cost when needed. Payment collection is tracked separately. For the initial batch, ₹2,800 + ₹3,200 + ₹8,500 = ₹14,500 earned, of which ₹2,800 is marked paid.

## Engineering limits

The matching method is a deterministic scoring algorithm. Its weights, assumed speed and distance factor should be evaluated against measured trips before operational use. The Agent dashboard loads booking histories together. Pagination and incremental event retrieval would reduce work on larger fleets.

# Archive — Deprecated Mongoose / MongoDB Files

These files were the Mongoose model definitions and MongoDB-only utilities
from before the full PostgreSQL migration (Phase 2).

They are kept here for reference only.  **Do not import them in production code.**
All data is now served by `src/db/repositories/`.

## Files

| File | Was used for |
|------|-------------|
| `models/user.model.js` | Mongoose User schema |
| `models/vehicle.model.js` | Mongoose Vehicle schema |
| `models/driver.model.js` | Mongoose Driver schema |
| `models/logisticsProvider.model.js` | Mongoose LogisticsProvider schema |
| `models/transportRequest.model.js` | Mongoose TransportRequest schema |
| `models/booking.model.js` | Mongoose Booking schema |
| `models/trip.model.js` | Mongoose Trip schema |
| `models/invoice.model.js` | Mongoose Invoice schema |
| `models/quotation.model.js` | Mongoose Quotation schema |
| `models/tracking.model.js` | Mongoose TrackingEvent schema |
| `models/crop.model.js` | Mongoose Crop schema |
| `models/auditlog.model.js` | Mongoose AuditLog schema |
| `models/review.model.js` | Mongoose Review schema |
| `utils/repairUsers.js` | One-off MongoDB user repair script |
| `utils/seedCrops.js` | MongoDB-only crop seed script |
| `utils/testAuthFlow.js` | Dev utility using Mongoose User model |
| `config/db.js` | Mongoose connection module |
| `utils/paginate.js` | Mongoose Model paginator |

## Cleanup

Once you are confident there are no remaining consumers, delete this entire
directory and remove `mongoose` from `package.json` dependencies.

# AgriMove — Smart Agricultural Transport & Supply Chain Management Platform

A production-grade MERN stack platform connecting farmers, logistics providers, drivers, and buyers for end-to-end agricultural shipment management.

---

## Table of Contents

- [Project Overview](#project-overview)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Folder Structure](#folder-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Development](#development)
- [Testing](#testing)
- [Docker](#docker)
- [API Documentation](#api-documentation)
- [Authentication & Authorization](#authentication--authorization)
- [Security](#security)
- [Deployment](#deployment)
- [Health & Readiness](#health--readiness)

---

## Project Overview

AgriMove connects:

| Role | Capabilities |
|---|---|
| **Farmer** | Create shipment requests, track deliveries, manage profile |
| **Buyer** | Receive and confirm shipments, track orders |
| **Logistics Provider** | Manage fleet, drivers, accept shipment jobs, verify company |
| **Driver** | Accept assignments, update GPS location, confirm delivery |
| **Admin** | Verify providers, manage users, view platform analytics |

**Version 1 scope:** Authentication, User Management, Logistics Providers, Drivers, Vehicles, Driver-Vehicle Assignment, Audit Logging.

**Sprint 5+ scope:** Shipments, Quotations, Live Tracking (Socket.IO), Notifications, Invoices, Analytics.

---

## Architecture

```
agrimove-backend/
├── src/
│   ├── config/          # DB, Logger, Cloudinary, Nodemailer, Socket.IO, Morgan
│   ├── constants/       # Roles, statuses, events — no magic strings
│   ├── middlewares/     # Auth, RBAC, requestId, validate, rate limit, sanitize
│   ├── modules/
│   │   ├── auth/        # JWT, OTP, password reset, session management
│   │   ├── users/       # Profile, address, notification preferences
│   │   ├── logistics/   # Provider profile, documents, verification
│   │   ├── drivers/     # Driver profile, license, availability, GPS
│   │   ├── vehicles/    # Fleet registry, status lifecycle, assignment
│   │   └── auditlog/    # Immutable event log with TTL
│   ├── routes/          # Master API router — /api/v1
│   └── utils/           # ApiError, ApiResponse, paginate, ownershipCheck, ...
├── tests/
│   ├── unit/            # Service logic, utilities (no HTTP, no DB)
│   ├── integration/     # API endpoints via Supertest
│   ├── security/        # IDOR, injection, RBAC, auth bypass
│   ├── helpers/         # Test factories and auth helpers
│   └── setup/           # Jest global setup/teardown
├── docs/                # Architecture, security, API documentation
├── Dockerfile
├── docker-compose.yml
└── .github/workflows/   # CI/CD pipeline
```

### Key Design Decisions

- **Feature-based modules** — every domain owns its full slice (model → service → controller → routes → validator)
- **Service layer** — all business logic in services; controllers are thin HTTP adapters
- **Ownership checks in service layer** — not just middleware; prevents IDOR at business logic level
- **Soft delete** — all entities use `isDeleted: false` default; hard deletion never used
- **Lean projections** — auth middleware loads minimal fields; full profiles loaded on-demand
- **Request correlation IDs** — every request gets `agrimove-{timestamp}-{hex}` ID for log tracing
- **Socket.IO JWT auth** — authentication enforced at handshake, not trusting client-supplied room names

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 |
| Framework | Express.js 4 |
| Database | MongoDB 7 / Mongoose 8 |
| Authentication | JWT (access 15m + refresh 7d), bcrypt 12 rounds |
| Validation | Zod (strict mode) |
| File storage | Cloudinary + Multer (memory storage) |
| Email | Nodemailer (Gmail SMTP) |
| Real-time | Socket.IO 4 (JWT-authenticated) |
| Logging | Winston + Morgan (structured + correlation IDs) |
| Security | Helmet, CORS, express-rate-limit, mongo-sanitize, HPP, xss |
| Testing | Jest + Supertest |
| Container | Docker (Node 20 Alpine, non-root user, dumb-init) |
| CI/CD | GitHub Actions |

---

## Getting Started

### Prerequisites

- Node.js 20+
- MongoDB 7+ (or MongoDB Atlas)
- Gmail account with App Password (for SMTP)
- Cloudinary account (free tier sufficient)

### Installation

```bash
# Clone the repository
git clone https://github.com/your-org/agrimove-backend.git
cd agrimove-backend

# Install dependencies
npm ci

# Copy environment template
cp .env.example .env

# Fill in your values
# (Required: MONGODB_URI, JWT secrets, SMTP credentials, Cloudinary credentials)
nano .env

# Start development server
npm run dev
```

---

## Environment Variables

See `.env.example` for the complete list with descriptions.

### Required

| Variable | Description |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_ACCESS_SECRET` | Min 32 chars, random string |
| `JWT_REFRESH_SECRET` | Min 32 chars, different from access secret |
| `SMTP_USER` | Gmail address for Nodemailer |
| `SMTP_PASS` | Gmail App Password (not your account password) |

### Optional with Defaults

| Variable | Default | Description |
|---|---|---|
| `NODE_ENV` | `development` | Environment mode |
| `PORT` | `5000` | Server port |
| `CLIENT_URL` | `http://localhost:5173` | Frontend URL for CORS |
| `ADDITIONAL_ORIGINS` | _(empty)_ | Comma-separated extra CORS origins |
| `BCRYPT_SALT_ROUNDS` | `12` | Higher = slower + more secure |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Access token lifetime |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | Refresh token lifetime |

### ⚠️ Never commit `.env`

The `.env` file is in `.gitignore`. `.env.example` contains only placeholder values and is safe to commit.

---

## Development

```bash
npm run dev       # Start with nodemon (hot reload)
npm run lint      # ESLint check
npm run lint:fix  # ESLint auto-fix
npm run format    # Prettier format
```

---

## Testing

```bash
npm test             # Run all tests (unit + integration + security)
npm run test:unit    # Unit tests only (fast, no DB)
npm run test:int     # Integration tests (requires MongoDB)
npm run test:sec     # Security/IDOR tests (requires MongoDB)
npm run test:cover   # Coverage report
```

### Test Environment

Tests use `.env.test` (committed, no real secrets). The test database name must contain "test" — the global setup enforces this as a safety guard.

Never run tests against the development or production database.

---

## Docker

```bash
# Build and start with local MongoDB
docker compose up

# Start only the API (using your .env for Atlas URI)
docker compose up api

# Stop
docker compose down

# Rebuild after dependency changes
docker compose build --no-cache
```

The Docker image:
- Uses Node 20 Alpine (minimal footprint)
- Runs as non-root user `nodejs` (uid=1001)
- Uses `dumb-init` for proper signal handling / graceful shutdown
- Contains no secrets — all configuration via environment variables
- Has a built-in healthcheck on `/health`

---

## API Documentation

Base URL: `http://localhost:5000/api/v1`

| Module | Docs |
|---|---|
| Authentication | [docs/api/AUTH_API.md](docs/api/AUTH_API.md) |
| Users | [docs/api/USER_API.md](docs/api/USER_API.md) |
| Logistics Providers | [docs/api/LOGISTICS_PROVIDER_API.md](docs/api/LOGISTICS_PROVIDER_API.md) |
| Drivers | [docs/api/DRIVER_API.md](docs/api/DRIVER_API.md) |
| Vehicles | [docs/api/VEHICLE_API.md](docs/api/VEHICLE_API.md) |

All endpoints follow the standard response envelope:

```json
{
  "success": true,
  "message": "Resource fetched successfully.",
  "data": { ... },
  "timestamp": "2026-08-16T10:00:00.000Z"
}
```

Errors include a `requestId` field for support tracing:

```json
{
  "success": false,
  "statusCode": 401,
  "requestId": "agrimove-1786900000000-a3f2c1",
  "message": "Invalid token. Please log in again.",
  "errors": [],
  "timestamp": "2026-08-16T10:00:00.000Z"
}
```

---

## Authentication & Authorization

- **JWT Access Token** (15 min) — sent in `Authorization: Bearer <token>` header
- **JWT Refresh Token** (7 days) — `HttpOnly; Secure; SameSite=Strict` cookie, path `/api/v1/auth`
- **Token rotation** — new pair issued on every `/auth/refresh` call
- **Reuse detection** — if a used refresh token is presented, ALL sessions are terminated
- **RBAC** — role checked by `authorize()` middleware, ownership verified in service layer

Roles: `FARMER`, `BUYER`, `LOGISTICS_PROVIDER`, `DRIVER`, `ADMIN`, `SUPER_ADMIN`

See [docs/SECURITY.md](docs/SECURITY.md) for the full security architecture.

---

## Security

- **Helmet** — 15 HTTP security headers
- **CORS** — allowlist only (configured via `CLIENT_URL` + `ADDITIONAL_ORIGINS`)
- **Rate limiting** — 100 req/15min global, 10 req/15min on auth endpoints
- **NoSQL injection** — `express-mongo-sanitize` strips `$` and `.` operators
- **XSS** — custom sanitizer using `xss` library
- **HPP** — HTTP Parameter Pollution protection
- **Body size** — 10KB maximum JSON payload
- **Socket.IO** — JWT authenticated on handshake; server-assigned rooms only

---

## Health & Readiness

| Endpoint | Purpose | Used By |
|---|---|---|
| `GET /health` | Liveness — is the process alive? | Docker HEALTHCHECK, uptime monitors |
| `GET /ready` | Readiness — is MongoDB connected? | Load balancers, Kubernetes readiness probe |

Both endpoints require no authentication and are excluded from rate limiting and Morgan logging.

---

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the complete deployment guide.

Quick reference:
1. Set all required environment variables in your hosting provider
2. `npm ci --omit=dev` (production dependencies only)
3. `node server.js` or use the Docker image
4. Configure load balancer to use `/ready` as the health check endpoint
5. Set up MongoDB Atlas with appropriate network access controls
6. Configure Cloudinary with signed upload presets for production

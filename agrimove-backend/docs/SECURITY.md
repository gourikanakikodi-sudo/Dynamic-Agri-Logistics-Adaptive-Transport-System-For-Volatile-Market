# AgriMove — Security Architecture

## Authentication Model

### JWT Token Architecture

```
Access Token (15 minutes)
  - Sent in: Authorization: Bearer <token>
  - Payload: { sub, role, email, type:'access', iss, aud, iat, exp }
  - Storage: Memory only (NOT localStorage — XSS risk)

Refresh Token (7 days)
  - Sent in: HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth cookie
  - Payload: { sub, type:'refresh', iss, aud, iat, exp }
  - DB copy: bcrypt-hashed in user.refreshTokens[] (max 5 per user)
  - On use:  old token deleted, new pair issued (rotation)
  - On reuse: ALL sessions cleared (theft detection response)
```

### OTP Security

- Generated with `crypto.randomInt()` — cryptographically secure
- Hashed with bcrypt (salt rounds 4) before storage — never stored plaintext
- 10-minute expiry enforced server-side
- Resend blocked if valid OTP exists (anti-spam)
- Forgot password / resend OTP always return success (no email enumeration)

### Password Security

- bcrypt with 12 salt rounds (production)
- Minimum 8 chars, must contain uppercase + lowercase + number
- Generic error message on login failure — prevents username enumeration
- All sessions invalidated on password change or reset

## Authorization (RBAC)

| Role | Scope |
|---|---|
| `FARMER` | Own profile, create shipments (Sprint 5), view verified providers |
| `BUYER` | Own profile, receive shipments, confirm delivery |
| `LOGISTICS_PROVIDER` | Own profile, own drivers, own vehicles |
| `DRIVER` | Own profile, own availability/location |
| `ADMIN` | User management, provider verification, audit logs |
| `SUPER_ADMIN` | Full platform access including admin management |

Authorization is enforced at TWO levels:
1. `authorize(...roles)` middleware — role check before controller runs
2. Service layer ownership checks — prevents IDOR even if middleware is bypassed

## IDOR Protection

Every provider-owned resource enforces:
```
vehicle.providerId === provider._id
driver.providerId  === provider._id
where provider.userId === req.user._id
```

Provider ID is never trusted from client input — always derived from `req.user._id`.

## Input Security

| Layer | Protection |
|---|---|
| Zod strict schemas | Unknown fields stripped on every endpoint |
| express-mongo-sanitize | Strips MongoDB `$` and `.` operators |
| xss library | Escapes HTML in all string fields |
| HPP | Prevents duplicate query parameter attacks |
| 10KB body limit | Prevents large payload / ZIP bomb attacks |
| Multer MIME whitelist | Only JPEG/PNG/WebP/PDF accepted |
| 5MB file size limit | Per-file |

## Socket.IO Security

Previous vulnerability (FIXED):
- Client could call `socket.emit('join', 'any-user-id')` to join any private room

Current implementation:
1. JWT verified on handshake via `socket.handshake.auth.token`
2. User fetched from DB (live status check — suspended users rejected)
3. Server automatically joins `user:{socket.user._id}` — client never specifies room
4. Client-initiated `join` events are silently ignored

## Provider Visibility Security

Previous vulnerability (FIXED):
- `GET /logistics-providers` exposed PENDING/REJECTED/SUSPENDED providers to farmers

Current implementation:
- Non-admins see only `verificationStatus: VERIFIED, isActive: true`
- Admins can filter by any status
- Non-admins' `verificationStatus` query param is ignored

## HTTP Security Headers (Helmet)

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: SAMEORIGIN`
- `Strict-Transport-Security` (production)
- `X-XSS-Protection: 0` (CSP replaces this)
- `Content-Security-Policy` (production only)
- `Referrer-Policy: no-referrer`
- `Cross-Origin-Resource-Policy: cross-origin` (for Cloudinary images)

## CORS

- Allowlist only — `CLIENT_URL` + `ADDITIONAL_ORIGINS` env vars
- No wildcard `*` ever used (incompatible with `credentials: true`)
- `credentials: true` required for HttpOnly cookie support
- Preflight cached for 24 hours

## Rate Limiting

| Limiter | Limit | Applied To |
|---|---|---|
| Global | 100 req / 15 min / IP | All routes |
| Auth | 10 req / 15 min / IP / endpoint | Auth routes only |

Limits are intentionally configured for tests via `.env.test` (1000/100) rather than disabling in production code.

## Audit Logging

All security-relevant events are recorded in the `auditlogs` collection:
- USER_LOGIN, USER_LOGOUT, PASSWORD_CHANGED
- PROVIDER_VERIFIED, PROVIDER_REJECTED, PROVIDER_SUSPENDED
- DRIVER_CREATED, VEHICLE_CREATED, DRIVER_VEHICLE_ASSIGNED
- USER_DELETED, USER_STATUS_CHANGED

Audit logs:
- Are append-only (no update or delete endpoints)
- Include actorId, actorRole, targetId, targetModel, IP, userAgent
- Auto-expire after 90 days via MongoDB TTL index
- Never contain passwords, tokens, OTPs, or other secrets

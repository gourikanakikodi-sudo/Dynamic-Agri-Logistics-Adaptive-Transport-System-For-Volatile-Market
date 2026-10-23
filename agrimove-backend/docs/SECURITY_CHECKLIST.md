# AgriMove — Security Checklist
## Sprint 3: Authentication Foundation

---

## Authentication Security

| # | Control | Implementation | Status |
|---|---|---|---|
| 1 | Passwords hashed with bcrypt | `bcrypt.hash(password, 12)` in User model pre-save hook | ✅ |
| 2 | Passwords never returned in API responses | `select: false` on password field; `toSafeObject()` strips it | ✅ |
| 3 | Password complexity enforced | Zod: min 8 chars, uppercase + lowercase + number | ✅ |
| 4 | Generic login error messages | "Invalid email or password." — no email enumeration | ✅ |
| 5 | Email verification required before login | `isEmailVerified` check in login service | ✅ |
| 6 | OTPs cryptographically secure | `crypto.randomInt()` — not `Math.random()` | ✅ |
| 7 | OTPs hashed before storage | `bcrypt.hash(otp, 4)` — never stored plaintext | ✅ |
| 8 | OTPs expire in 10 minutes | `getOTPExpiry()` — enforced before bcrypt.compare | ✅ |
| 9 | OTP spam prevention | Block resend if valid OTP already exists | ✅ |
| 10 | Forgot password silent on unknown email | Returns success regardless — prevents enumeration | ✅ |

---

## JWT Security

| # | Control | Implementation | Status |
|---|---|---|---|
| 11 | Short-lived access tokens | 15 minute expiry | ✅ |
| 12 | Access tokens in memory only | Never in localStorage/sessionStorage | ✅ |
| 13 | Refresh tokens in HttpOnly cookie | `httpOnly: true` — not accessible via JavaScript | ✅ |
| 14 | Refresh token cookie is Secure | `secure: true` in production (HTTPS only) | ✅ |
| 15 | Refresh token cookie is SameSite=Strict | CSRF protection | ✅ |
| 16 | Refresh token cookie path-restricted | `path: '/api/v1/auth'` — not sent to other routes | ✅ |
| 17 | Refresh tokens hashed in database | `bcrypt.hash(refreshToken, 4)` — not plaintext | ✅ |
| 18 | Refresh token rotation on every use | Old token removed, new pair issued | ✅ |
| 19 | Token reuse detection | All sessions cleared if used token not in DB | ✅ |
| 20 | JWT issuer + audience validation | `issuer: 'agrimove-api', audience: 'agrimove-client'` | ✅ |
| 21 | JWT type guard | Access token cannot be used where refresh expected | ✅ |
| 22 | JWT secret minimum length enforced | Config validates 32+ character secrets at startup | ✅ |
| 23 | All sessions invalidated on password change | `refreshTokens = []` after password change/reset | ✅ |
| 24 | Multi-device session cap | Max 5 active sessions (oldest dropped) | ✅ |

---

## Transport Security

| # | Control | Implementation | Status |
|---|---|---|---|
| 25 | Security headers | Helmet (15 headers: CSP, HSTS, X-Frame-Options, etc.) | ✅ |
| 26 | CORS restricted to allowed origins | Whitelist: CLIENT_URL only. No wildcard `*` | ✅ |
| 27 | CORS credentials support | `credentials: true` for cookie support | ✅ |
| 28 | Request body size limit | `express.json({ limit: '10kb' })` | ✅ |
| 29 | HTTP Parameter Pollution protection | `hpp` middleware — prevents duplicate param attacks | ✅ |

---

## Input Security

| # | Control | Implementation | Status |
|---|---|---|---|
| 30 | Schema validation on all inputs | Zod validates every request body before controller | ✅ |
| 31 | MongoDB injection prevention | `express-mongo-sanitize` strips `$` and `.` operators | ✅ |
| 32 | Injection attempts logged | `onSanitize` callback logs suspicious requests | ✅ |
| 33 | XSS prevention | Custom `xssClean` middleware using `xss` library | ✅ |
| 34 | Input trimming and lowercasing | Applied in Zod schemas (email, names) | ✅ |
| 35 | Unknown fields stripped | Zod `parse()` strips fields not in schema | ✅ |

---

## Rate Limiting

| # | Control | Implementation | Status |
|---|---|---|---|
| 36 | Global rate limit | 100 requests / 15 min / IP | ✅ |
| 37 | Auth route rate limit | 10 requests / 15 min / IP / endpoint | ✅ |
| 38 | Rate limit response matches API format | Custom `handler` returns standard ApiError shape | ✅ |
| 39 | Standard rate limit headers | `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` | ✅ |

---

## File Upload Security

| # | Control | Implementation | Status |
|---|---|---|---|
| 40 | File size limit | 5MB maximum per file | ✅ |
| 41 | MIME type whitelist | Images: JPEG/PNG/WebP. Documents: + PDF | ✅ |
| 42 | Memory storage (no disk writes) | `multer.memoryStorage()` — no temp file attacks | ✅ |
| 43 | File count limits | Per upload type (1–4 files) | ✅ |
| 44 | Multer errors properly handled | `handleUpload()` wrapper forwards to global handler | ✅ |

---

## Operational Security

| # | Control | Implementation | Status |
|---|---|---|---|
| 45 | Stack traces hidden in production | `errorHandler.middleware.js` — stack only in dev | ✅ |
| 46 | Sensitive env vars validated at startup | `config/env.js` — fails fast on missing vars | ✅ |
| 47 | `.env` in `.gitignore` | Secrets never committed to version control | ✅ |
| 48 | Soft delete only | `isDeleted` flag — no hard delete of user records | ✅ |
| 49 | Suspended/inactive accounts blocked | `authenticate` middleware checks `user.status` | ✅ |
| 50 | Live user DB lookup on every request | Suspended mid-session users rejected immediately | ✅ |
| 51 | Security events logged | Injection attempts, token reuse → Winston warn/error | ✅ |
| 52 | Graceful shutdown on SIGTERM/SIGINT | `server.js` — closes connections before exit | ✅ |
| 53 | Unhandled rejection / exception guards | `server.js` — logs and exits cleanly | ✅ |
| 54 | 0 npm vulnerabilities | `npm audit` clean after multer@2 + nodemailer@9.0.4 | ✅ |

---

## RBAC Security

| # | Control | Implementation | Status |
|---|---|---|---|
| 55 | Role checked on every protected route | `authorize(...roles)` middleware | ✅ |
| 56 | Role loaded from live DB | Not from JWT payload alone — DB fetch in authenticate | ✅ |
| 57 | ADMIN/SUPER_ADMIN not publicly registerable | `REGISTERABLE_ROLES` constant excludes them | ✅ |
| 58 | Descriptive 403 messages for debugging | Shows required roles and actual role | ✅ |

---

## Known Limitations (V2 Improvements)

| # | Limitation | V2 Solution |
|---|---|---|
| L1 | Rate limiting is per-IP only | Per-user rate limiting after auth + Redis distributed store |
| L2 | Live DB lookup on every request adds ~1–2ms | Redis user session cache (5 min TTL) |
| L3 | No brute-force account lockout | Track failed attempts, lock after N failures |
| L4 | No refresh token absolute expiry | Add `issuedAt` + max 30-day absolute expiry regardless of rotation |
| L5 | Audit logs not yet wired to auth events | Sprint 4: AuditLogService called from AuthService |
| L6 | No IP allowlisting for Admin accounts | V2: Admin accounts restricted to known IP ranges |

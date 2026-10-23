# AgriMove — Authentication Flow Diagrams

---

## 1. Registration & Email Verification Flow

```
CLIENT                          SERVER                          DATABASE / EMAIL
  │                               │                                    │
  │── POST /auth/register ────────►│                                    │
  │   { fullName, email,          │                                    │
  │     phone, password, role }   │                                    │
  │                               │── Zod Validate ──────────────────►│ (sync)
  │                               │── Check duplicate email/phone ────►│ User.findOne()
  │                               │◄─ No duplicate ───────────────────│
  │                               │── Generate 6-digit OTP             │
  │                               │── bcrypt.hash(OTP, 4)              │
  │                               │── getOTPExpiry() → +10 min         │
  │                               │── bcrypt.hash(password, 12)        │
  │                               │── User.create() ──────────────────►│ status=PENDING
  │                               │◄─ User created ───────────────────│
  │                               │── sendVerificationEmail() ────────────────────────────►│ (async, fire-and-forget)
  │◄─ 201 { user } ───────────────│                                    │
  │                               │                                    │
  │   [User checks email]         │                                    │
  │                               │                                    │
  │── POST /auth/verify-email ───►│                                    │
  │   { email, otp }              │                                    │
  │                               │── Zod Validate                     │
  │                               │── User.findOne({ email })         ►│ (select +OTP fields)
  │                               │── isOTPExpired() check             │
  │                               │── bcrypt.compare(otp, hash)        │
  │                               │── OTP valid ✓                      │
  │                               │── generateTokenPair(user)          │
  │                               │── bcrypt.hash(refreshToken, 4)     │
  │                               │── user.save()  ───────────────────►│ status=ACTIVE
  │                               │   { isEmailVerified: true,         │ isEmailVerified: true
  │                               │     refreshTokens: [hash] }        │ refreshTokens: [hash]
  │                               │── sendWelcomeEmail() ──────────────────────────────────►│ (async)
  │◄─ Set Cookie: refreshToken ───│
  │◄─ 200 { user, accessToken } ──│
  │                               │                                    │
```

---

## 2. Login Flow

```
CLIENT                          SERVER                          DATABASE
  │                               │                                    │
  │── POST /auth/login ───────────►│                                    │
  │   { email, password }         │                                    │
  │                               │── Zod Validate                     │
  │                               │── User.findOne({ email })─────────►│ (select +password +refreshTokens)
  │                               │◄─ User document ──────────────────│
  │                               │── Check user.status                │
  │                               │   (SUSPENDED / INACTIVE → 403)     │
  │                               │── Check isEmailVerified            │
  │                               │   (false → 403)                    │
  │                               │── bcrypt.compare(password, hash)   │
  │                               │── Password valid ✓                 │
  │                               │── generateTokenPair(user)          │
  │                               │── bcrypt.hash(refreshToken, 4)     │
  │                               │── Append to refreshTokens[]        │
  │                               │   (cap at 5 — oldest dropped)      │
  │                               │── user.save() ─────────────────────►│ lastLoginAt, loginCount
  │◄─ Set Cookie: refreshToken ───│                                    │
  │◄─ 200 { user, accessToken } ──│                                    │
  │                               │                                    │
  │  [Client stores accessToken   │                                    │
  │   in memory — NOT localStorage]                                    │
```

---

## 3. Authenticated Request Flow

```
CLIENT                          SERVER                          DATABASE
  │                               │                                    │
  │── GET /auth/me ───────────────►│                                    │
  │   Authorization: Bearer <AT>  │                                    │
  │                               │── authenticate middleware          │
  │                               │── Extract token from header        │
  │                               │── verifyToken(token, 'access')     │
  │                               │   (checks signature, expiry,       │
  │                               │    issuer, audience, type)         │
  │                               │── JWT valid ✓                      │
  │                               │── User.findById(decoded.sub) ─────►│ (select -sensitive fields)
  │                               │◄─ User document ──────────────────│
  │                               │── Check user.status                │
  │                               │── Check user.isEmailVerified       │
  │                               │── req.user = user                  │
  │                               │── Controller: return user          │
  │◄─ 200 { user } ───────────────│                                    │
```

---

## 4. Token Refresh Flow (Rotation)

```
CLIENT                          SERVER                          DATABASE
  │                               │                                    │
  │  [Access token expires]       │                                    │
  │                               │                                    │
  │── POST /auth/refresh ─────────►│                                    │
  │   Cookie: refreshToken=<RT>   │                                    │
  │                               │── Extract RT from cookie           │
  │                               │── verifyToken(RT, 'refresh')       │
  │                               │── JWT valid ✓ → decoded.sub        │
  │                               │── User.findById(sub) ──────────────►│ (select +refreshTokens)
  │                               │◄─ User with token hashes ─────────│
  │                               │── Find matching hash               │
  │                               │   (bcrypt.compare each)            │
  │                               │                                    │
  │                               │   ┌─ Match found ─────────────────────────────────┐
  │                               │   │  generateTokenPair(user)                      │
  │                               │   │  bcrypt.hash(newRefreshToken, 4)              │
  │                               │   │  Remove old hash, add new hash                │
  │                               │   │  user.save() ─────────────────►│ tokens rotated
  │                               │   └───────────────────────────────────────────────┘
  │                               │
  │                               │   ┌─ No match (REUSE DETECTED) ───────────────────┐
  │                               │   │  [SECURITY EVENT logged]                      │
  │                               │   │  user.refreshTokens = []                      │
  │                               │   │  user.save() ─────────────────►│ ALL sessions cleared
  │                               │   │  → 401 "Session invalid"                      │
  │                               │   └───────────────────────────────────────────────┘
  │                               │
  │◄─ Set Cookie: new refreshToken│
  │◄─ 200 { accessToken: <new> } ─│
```

---

## 5. Password Reset Flow

```
CLIENT                          SERVER                          DATABASE / EMAIL
  │                               │                                    │
  │── POST /auth/forgot-password ─►│                                    │
  │   { email }                   │                                    │
  │                               │── User.findOne({ email }) ────────►│
  │                               │   (silent if not found)            │
  │                               │── Generate OTP, hash, store        │
  │                               │── user.save() ─────────────────────►│ passwordResetOTP
  │                               │── sendPasswordResetEmail() ─────────────────────────►│
  │◄─ 200 "If account exists..." ─│                                    │
  │                               │                                    │
  │   [User checks email for OTP] │                                    │
  │                               │                                    │
  │── POST /auth/reset-password ──►│                                    │
  │   { email, otp,               │                                    │
  │     newPassword,              │                                    │
  │     confirmPassword }         │                                    │
  │                               │── Zod cross-field validate         │
  │                               │   (passwords match, complexity)    │
  │                               │── User.findOne() ──────────────────►│ (select +OTP +tokens)
  │                               │── isOTPExpired() check             │
  │                               │── bcrypt.compare(otp, hash)        │
  │                               │── OTP valid ✓                      │
  │                               │── user.password = newPassword      │
  │                               │   (pre-save hook hashes it)        │
  │                               │── user.refreshTokens = []          │
  │                               │── user.passwordResetOTP = undefined│
  │                               │── user.save() ─────────────────────►│ ALL sessions cleared
  │◄─ Clear Cookie: refreshToken ─│                                    │
  │◄─ 200 "Reset successful..." ──│                                    │
```

---

## 6. RBAC Authorization Flow

```
CLIENT                          SERVER
  │                               │
  │── GET /api/v1/admin/users ───►│
  │   Authorization: Bearer <AT>  │
  │                               │── authenticate middleware
  │                               │   (verifies JWT, fetches user,
  │                               │    sets req.user)
  │                               │
  │                               │── authorize('ADMIN', 'SUPER_ADMIN') middleware
  │                               │   if (!roles.includes(req.user.role))
  │                               │
  │                               │   ┌─ Role matches ────────────────┐
  │                               │   │  next() → controller          │
  │                               │   └───────────────────────────────┘
  │                               │
  │                               │   ┌─ Role does NOT match ─────────┐
  │                               │   │  → 403 Forbidden              │
  │                               │   │  "Access denied. Requires:    │
  │                               │   │   ADMIN, SUPER_ADMIN.         │
  │                               │   │   Your role: FARMER."         │
  │                               │   └───────────────────────────────┘
```

---

## 7. JWT Token Lifecycle

```
┌─────────────────────────────────────────────────────────────────┐
│                     ACCESS TOKEN                                │
│  Lifespan: 15 minutes                                           │
│  Storage:  Memory (Redux state / in-memory variable)           │
│  Sent via: Authorization: Bearer <token> header               │
│  Payload:  { sub, role, email, type:'access',                  │
│              iss, aud, iat, exp }                               │
│  On expiry: Client calls /auth/refresh                         │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                     REFRESH TOKEN                               │
│  Lifespan: 7 days                                               │
│  Storage:  HttpOnly Secure SameSite=Strict Cookie              │
│  Sent via: Automatically by browser on /api/v1/auth/* routes  │
│  DB copy:  bcrypt hash stored in user.refreshTokens[]          │
│  Payload:  { sub, type:'refresh', iss, aud, iat, exp }         │
│  On use:   Old token deleted, new token issued (rotation)      │
│  On reuse: ALL sessions cleared (theft response)               │
└─────────────────────────────────────────────────────────────────┘
```

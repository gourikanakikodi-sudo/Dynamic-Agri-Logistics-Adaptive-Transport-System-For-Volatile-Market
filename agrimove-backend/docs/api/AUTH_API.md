# AgriMove API — Authentication Module
## Complete API Reference | Version 1.0

Base URL: `http://localhost:5000/api/v1`

---

## Standard Response Envelope

Every response — success or error — follows this shape.

### Success
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Human-readable message",
  "data": { },
  "timestamp": "2025-08-05T10:30:00.000Z"
}
```

### Error
```json
{
  "success": false,
  "statusCode": 400,
  "message": "Validation failed",
  "errors": [
    { "field": "email", "message": "Valid email address is required" }
  ],
  "timestamp": "2025-08-05T10:30:00.000Z"
}
```

---

## Rate Limiting

All auth endpoints share a strict rate limit:
- **10 requests per 15 minutes per IP per endpoint**
- Exceeding returns `429 Too Many Requests`
- Headers: `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`

---

## Cookie Behaviour

The refresh token is **never** in the response body.
It is set as an `HttpOnly; Secure; SameSite=Strict` cookie on the `/api/v1/auth` path.

In Postman: enable **"Automatically follow redirects"** and **"Send cookies"**.

---

## Endpoints

---

### 1. Register

**POST** `/api/v1/auth/register`

Creates a new user account. Sends a 6-digit OTP to the provided email.
Account status is `PENDING_VERIFICATION` until email is verified.

**Request Body**
```json
{
  "fullName": "Ramesh Kumar Patel",
  "email": "ramesh@example.com",
  "phone": "9876543210",
  "password": "SecurePass1",
  "role": "FARMER"
}
```

**Validation Rules**
| Field | Rules |
|---|---|
| `fullName` | Required. String. 2–100 chars. Letters, spaces, `.`, `'`, `-` only. |
| `email` | Required. Valid email format. Lowercased. Unique across platform. |
| `phone` | Required. 10-digit Indian mobile (starts with 6–9). Unique. |
| `password` | Required. 8–72 chars. Must contain uppercase, lowercase, number. |
| `role` | Required. One of: `FARMER`, `BUYER`, `LOGISTICS_PROVIDER`, `DRIVER`. |

**Success — 201 Created**
```json
{
  "success": true,
  "statusCode": 201,
  "message": "Registration successful. Please check your email for the verification code.",
  "data": {
    "user": {
      "_id": "665a1b2c3d4e5f6789abcd01",
      "fullName": "Ramesh Kumar Patel",
      "email": "ramesh@example.com",
      "phone": "9876543210",
      "role": "FARMER",
      "status": "PENDING_VERIFICATION",
      "isEmailVerified": false
    }
  }
}
```

**Error Responses**
| Code | Message |
|---|---|
| 400 | Validation failed (field-level errors in `errors[]`) |
| 409 | An account with this email already exists. |
| 409 | An account with this phone number already exists. |

---

### 2. Verify Email

**POST** `/api/v1/auth/verify-email`

Confirms the OTP sent to the user's email. On success, activates the account,
issues an access token in the response body, and sets the refresh token cookie.

**Request Body**
```json
{
  "email": "ramesh@example.com",
  "otp": "847291"
}
```

**Validation Rules**
| Field | Rules |
|---|---|
| `email` | Required. Valid email. |
| `otp` | Required. Exactly 6 numeric digits. |

**Success — 200 OK**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Email verified successfully. Welcome to AgriMove!",
  "data": {
    "user": {
      "_id": "665a1b2c3d4e5f6789abcd01",
      "fullName": "Ramesh Kumar Patel",
      "email": "ramesh@example.com",
      "role": "FARMER",
      "status": "ACTIVE",
      "isEmailVerified": true
    },
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

**Cookie Set:** `refreshToken=<token>; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Max-Age=604800`

**Error Responses**
| Code | Message |
|---|---|
| 400 | Invalid OTP. Please check and try again. |
| 404 | No account found with this email address. |
| 409 | This email address has already been verified. |
| 422 | OTP has expired. Please request a new verification code. |

---

### 3. Resend OTP

**POST** `/api/v1/auth/resend-otp`

Resends the email verification OTP. Blocked if a valid OTP already exists (prevents spam).
Always returns success to prevent email enumeration.

**Request Body**
```json
{
  "email": "ramesh@example.com"
}
```

**Success — 200 OK**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "If an unverified account exists for this email, a new verification code has been sent."
}
```

**Error Responses**
| Code | Message |
|---|---|
| 409 | This email address has already been verified. |
| 429 | A verification code was already sent. Please wait N minute(s). |

---

### 4. Login

**POST** `/api/v1/auth/login`

Authenticates user credentials. Returns access token in body, sets refresh token cookie.
**Note:** Error messages are deliberately generic to prevent email enumeration.

**Request Body**
```json
{
  "email": "ramesh@example.com",
  "password": "SecurePass1"
}
```

**Validation Rules**
| Field | Rules |
|---|---|
| `email` | Required. Valid email. |
| `password` | Required. Non-empty string. |

**Success — 200 OK**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Login successful.",
  "data": {
    "user": {
      "_id": "665a1b2c3d4e5f6789abcd01",
      "fullName": "Ramesh Kumar Patel",
      "email": "ramesh@example.com",
      "role": "FARMER",
      "status": "ACTIVE",
      "isEmailVerified": true,
      "lastLoginAt": "2025-08-05T10:30:00.000Z"
    },
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

**Cookie Set:** `refreshToken=<token>; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`

**Error Responses**
| Code | Message |
|---|---|
| 401 | Invalid email or password. |
| 403 | Please verify your email address before logging in. |
| 403 | Your account has been suspended. Please contact support. |
| 403 | Your account is inactive. Please contact support. |

---

### 5. Refresh Token

**POST** `/api/v1/auth/refresh`

Rotates the refresh token and issues a new access token.
The incoming refresh token cookie is automatically consumed and a new one is set.
If a previously-used token is detected, all sessions are cleared (reuse attack response).

**Request Body:** None — reads from the `refreshToken` cookie automatically.

**Success — 200 OK**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Token refreshed successfully.",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

**Cookie Rotated:** Old `refreshToken` cookie replaced with a new one.

**Error Responses**
| Code | Message |
|---|---|
| 401 | Refresh token not provided. |
| 401 | Invalid or expired refresh token. Please log in again. |
| 401 | Session invalid. All active sessions have been terminated for security. |

---

### 6. Get Current User

**GET** `/api/v1/auth/me`

Returns the authenticated user's profile. Requires valid access token.

**Headers**
```
Authorization: Bearer <accessToken>
```

**Success — 200 OK**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "User profile fetched successfully.",
  "data": {
    "user": {
      "_id": "665a1b2c3d4e5f6789abcd01",
      "fullName": "Ramesh Kumar Patel",
      "email": "ramesh@example.com",
      "phone": "9876543210",
      "role": "FARMER",
      "status": "ACTIVE",
      "isEmailVerified": true,
      "avatar": { "url": "", "publicId": "" },
      "address": { "street": "", "city": "", "state": "", "pinCode": "" },
      "notificationPreferences": {
        "emailOnStatusChange": true,
        "emailOnInvoice": true,
        "emailOnAnnouncement": true
      },
      "lastLoginAt": "2025-08-05T10:30:00.000Z",
      "loginCount": 12,
      "createdAt": "2025-03-15T10:00:00.000Z"
    }
  }
}
```

**Error Responses**
| Code | Message |
|---|---|
| 401 | Access denied. No token provided. Please log in. |
| 401 | Invalid token. Please log in again. |
| 401 | Your session has expired. Please log in again. |
| 403 | Your account has been suspended. |

---

### 7. Logout

**POST** `/api/v1/auth/logout`

Invalidates the current device session by removing the active refresh token from the DB.
Clears the refresh token cookie.

**Headers**
```
Authorization: Bearer <accessToken>
```

**Request Body:** None

**Success — 200 OK**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Logged out successfully."
}
```

**Cookie Cleared:** `refreshToken` cookie removed.

---

### 8. Logout All Devices

**POST** `/api/v1/auth/logout-all`

Clears ALL refresh tokens for the user — terminates every active session across all devices.

**Headers**
```
Authorization: Bearer <accessToken>
```

**Success — 200 OK**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Logged out from all devices successfully."
}
```

---

### 9. Forgot Password

**POST** `/api/v1/auth/forgot-password`

Sends a password reset OTP to the registered email.
Always returns success — never reveals whether an email is registered.

**Request Body**
```json
{
  "email": "ramesh@example.com"
}
```

**Success — 200 OK**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "If an account exists for this email, a password reset code has been sent."
}
```

**Error Responses**
| Code | Message |
|---|---|
| 429 | A reset code was already sent. Please wait N minute(s). |

---

### 10. Reset Password

**POST** `/api/v1/auth/reset-password`

Verifies the reset OTP and updates the password.
All active sessions are invalidated after reset.

**Request Body**
```json
{
  "email": "ramesh@example.com",
  "otp": "391047",
  "newPassword": "NewSecurePass1",
  "confirmPassword": "NewSecurePass1"
}
```

**Validation Rules**
| Field | Rules |
|---|---|
| `email` | Required. Valid email. |
| `otp` | Required. 6 numeric digits. |
| `newPassword` | Required. 8–72 chars. Must contain uppercase, lowercase, number. |
| `confirmPassword` | Required. Must match `newPassword`. |

**Success — 200 OK**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Password reset successful. All active sessions have been terminated. Please log in again."
}
```

**Error Responses**
| Code | Message |
|---|---|
| 400 | Invalid reset code. Please check and try again. |
| 400 | Passwords do not match. |
| 404 | No account found with this email address. |
| 422 | Reset code has expired. Please request a new one. |

---

### 11. Change Password

**PATCH** `/api/v1/auth/change-password`

Changes password for an authenticated user. Requires the current password.
All sessions terminated after change — user must log in again.

**Headers**
```
Authorization: Bearer <accessToken>
```

**Request Body**
```json
{
  "currentPassword": "SecurePass1",
  "newPassword": "NewSecurePass2",
  "confirmPassword": "NewSecurePass2"
}
```

**Validation Rules**
| Field | Rules |
|---|---|
| `currentPassword` | Required. Must match current bcrypt hash. |
| `newPassword` | Required. 8–72 chars. Uppercase + lowercase + number. Must differ from current. |
| `confirmPassword` | Required. Must match `newPassword`. |

**Success — 200 OK**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Password changed successfully. Please log in again with your new password."
}
```

**Error Responses**
| Code | Message |
|---|---|
| 400 | Current password is incorrect. |
| 400 | New password must be different from current password. |
| 401 | Access denied. No token provided. |

---

## Complete Endpoint Summary

| # | Method | Endpoint | Auth | Description |
|---|---|---|---|---|
| 1 | POST | `/auth/register` | Public | Register new account |
| 2 | POST | `/auth/verify-email` | Public | Verify email with OTP |
| 3 | POST | `/auth/resend-otp` | Public | Resend verification OTP |
| 4 | POST | `/auth/login` | Public | Login |
| 5 | POST | `/auth/refresh` | Cookie | Refresh access token |
| 6 | GET | `/auth/me` | Bearer | Get current user |
| 7 | POST | `/auth/logout` | Bearer | Logout current device |
| 8 | POST | `/auth/logout-all` | Bearer | Logout all devices |
| 9 | POST | `/auth/forgot-password` | Public | Request password reset |
| 10 | POST | `/auth/reset-password` | Public | Reset password with OTP |
| 11 | PATCH | `/auth/change-password` | Bearer | Change password |

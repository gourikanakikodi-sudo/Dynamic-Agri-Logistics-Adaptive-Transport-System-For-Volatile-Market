# AgriMove — Postman Testing Guide
## Authentication Module | Sprint 3

---

## Setup

### 1. Create Postman Environment: `AgriMove Dev`

| Variable | Initial Value | Current Value |
|---|---|---|
| `BASE_URL` | `http://localhost:5000/api/v1` | (same) |
| `ACCESS_TOKEN` | _(empty)_ | Auto-filled by login test |
| `TEST_EMAIL` | `test.farmer@example.com` | (same) |
| `TEST_PHONE` | `9876543210` | (same) |
| `TEST_PASSWORD` | `TestPass1` | (same) |
| `OTP` | _(empty)_ | Fill manually from email |

### 2. Collection-level Pre-request Script

Add this to the collection's **Pre-request Script** tab:

```javascript
// Automatically attach Authorization header for requests that need it
const token = pm.environment.get('ACCESS_TOKEN');
if (token) {
    pm.request.headers.add({
        key: 'Authorization',
        value: `Bearer ${token}`
    });
}
```

### 3. Login Test Script

Add this to the **Tests** tab of the Login request to auto-save the token:

```javascript
if (pm.response.code === 200) {
    const body = pm.response.json();
    if (body.data && body.data.accessToken) {
        pm.environment.set('ACCESS_TOKEN', body.data.accessToken);
        console.log('Access token saved to environment');
    }
}
```

---

## Test Cases

---

### TC-01: Register — Valid Farmer

**Request:** POST `{{BASE_URL}}/auth/register`

```json
{
  "fullName": "Ramesh Kumar Patel",
  "email": "{{TEST_EMAIL}}",
  "phone": "{{TEST_PHONE}}",
  "password": "{{TEST_PASSWORD}}",
  "role": "FARMER"
}
```

**Expected:** `201 Created`

**Tests:**
```javascript
pm.test("Status 201", () => pm.response.to.have.status(201));
pm.test("Success true", () => pm.expect(pm.response.json().success).to.be.true);
pm.test("User returned", () => pm.expect(pm.response.json().data.user).to.exist);
pm.test("Status is PENDING_VERIFICATION", () => {
    pm.expect(pm.response.json().data.user.status).to.equal('PENDING_VERIFICATION');
});
pm.test("Password NOT in response", () => {
    pm.expect(JSON.stringify(pm.response.json())).to.not.include('password');
});
pm.test("Timestamp present", () => pm.expect(pm.response.json().timestamp).to.exist);
```

---

### TC-02: Register — Duplicate Email

**Request:** POST `{{BASE_URL}}/auth/register` (same body as TC-01)

**Expected:** `409 Conflict`

**Tests:**
```javascript
pm.test("Status 409", () => pm.response.to.have.status(409));
pm.test("Success false", () => pm.expect(pm.response.json().success).to.be.false);
pm.test("Correct error message", () => {
    pm.expect(pm.response.json().message).to.include('already exists');
});
```

---

### TC-03: Register — Invalid Password (no uppercase)

```json
{
  "fullName": "Test User",
  "email": "weak@example.com",
  "phone": "9123456789",
  "password": "weakpass1",
  "role": "FARMER"
}
```

**Expected:** `400 Bad Request`

**Tests:**
```javascript
pm.test("Status 400", () => pm.response.to.have.status(400));
pm.test("Errors array present", () => {
    pm.expect(pm.response.json().errors).to.be.an('array').with.lengthOf.above(0);
});
pm.test("Password field error", () => {
    const errors = pm.response.json().errors;
    const passwordError = errors.find(e => e.field === 'password');
    pm.expect(passwordError).to.exist;
});
```

---

### TC-04: Register — Invalid Role

```json
{
  "role": "SUPER_ADMIN"
}
```

**Expected:** `400 Bad Request` — SUPER_ADMIN is not a registerable role.

---

### TC-05: Register — Invalid Phone

```json
{
  "phone": "1234567890"
}
```

**Expected:** `400 Bad Request` — Phone must start with 6–9.

---

### TC-06: Verify Email — Valid OTP

**Request:** POST `{{BASE_URL}}/auth/verify-email`

```json
{
  "email": "{{TEST_EMAIL}}",
  "otp": "{{OTP}}"
}
```

*(Get OTP from the email sent during registration)*

**Expected:** `200 OK`

**Tests:**
```javascript
pm.test("Status 200", () => pm.response.to.have.status(200));
pm.test("Access token present", () => {
    pm.expect(pm.response.json().data.accessToken).to.exist;
    pm.environment.set('ACCESS_TOKEN', pm.response.json().data.accessToken);
});
pm.test("Status is ACTIVE", () => {
    pm.expect(pm.response.json().data.user.status).to.equal('ACTIVE');
});
pm.test("isEmailVerified true", () => {
    pm.expect(pm.response.json().data.user.isEmailVerified).to.be.true;
});
pm.test("Refresh cookie set", () => {
    pm.expect(pm.cookies.has('refreshToken')).to.be.true;
});
```

---

### TC-07: Verify Email — Wrong OTP

```json
{
  "email": "{{TEST_EMAIL}}",
  "otp": "000000"
}
```

**Expected:** `400 Bad Request`

---

### TC-08: Verify Email — Expired OTP

*(Wait 10 minutes after registration before testing)*

**Expected:** `422 Unprocessable Entity`

---

### TC-09: Login — Valid Credentials

**Request:** POST `{{BASE_URL}}/auth/login`

```json
{
  "email": "{{TEST_EMAIL}}",
  "password": "{{TEST_PASSWORD}}"
}
```

**Expected:** `200 OK`

**Tests:**
```javascript
pm.test("Status 200", () => pm.response.to.have.status(200));
pm.test("Access token present", () => {
    const token = pm.response.json().data.accessToken;
    pm.expect(token).to.exist;
    pm.environment.set('ACCESS_TOKEN', token);
});
pm.test("Refresh token NOT in body", () => {
    pm.expect(JSON.stringify(pm.response.json())).to.not.include('refreshToken');
});
pm.test("Refresh cookie set", () => {
    pm.expect(pm.cookies.has('refreshToken')).to.be.true;
});
pm.test("Role present", () => {
    pm.expect(pm.response.json().data.user.role).to.equal('FARMER');
});
```

---

### TC-10: Login — Wrong Password

```json
{
  "email": "{{TEST_EMAIL}}",
  "password": "WrongPass9"
}
```

**Expected:** `401 Unauthorized`

**Tests:**
```javascript
pm.test("Status 401", () => pm.response.to.have.status(401));
pm.test("Generic error message", () => {
    // Must NOT reveal whether email exists
    pm.expect(pm.response.json().message).to.equal('Invalid email or password.');
});
```

---

### TC-11: Login — Non-existent Email

```json
{
  "email": "nobody@example.com",
  "password": "TestPass1"
}
```

**Expected:** `401 Unauthorized` — Same message as wrong password (no enumeration).

---

### TC-12: Get Current User — Valid Token

**Request:** GET `{{BASE_URL}}/auth/me`
**Headers:** `Authorization: Bearer {{ACCESS_TOKEN}}`

**Expected:** `200 OK`

**Tests:**
```javascript
pm.test("Status 200", () => pm.response.to.have.status(200));
pm.test("User object returned", () => pm.expect(pm.response.json().data.user).to.exist);
pm.test("Sensitive fields absent", () => {
    const body = JSON.stringify(pm.response.json());
    pm.expect(body).to.not.include('"password"');
    pm.expect(body).to.not.include('"refreshTokens"');
    pm.expect(body).to.not.include('"emailVerificationOTP"');
    pm.expect(body).to.not.include('"passwordResetOTP"');
});
```

---

### TC-13: Get Current User — No Token

**Request:** GET `{{BASE_URL}}/auth/me` (no Authorization header)

**Expected:** `401 Unauthorized`

---

### TC-14: Get Current User — Expired Token

**Request:** GET `{{BASE_URL}}/auth/me` with a manually-expired token

**Expected:** `401` — "Your session has expired. Please log in again."

---

### TC-15: Refresh Token

**Request:** POST `{{BASE_URL}}/auth/refresh` (no body — uses cookie)

**Expected:** `200 OK`

**Tests:**
```javascript
pm.test("Status 200", () => pm.response.to.have.status(200));
pm.test("New access token present", () => {
    const token = pm.response.json().data.accessToken;
    pm.expect(token).to.exist;
    pm.environment.set('ACCESS_TOKEN', token);
});
pm.test("New refresh cookie set", () => {
    pm.expect(pm.cookies.has('refreshToken')).to.be.true;
});
```

---

### TC-16: Refresh — No Cookie

**Request:** POST `{{BASE_URL}}/auth/refresh` (clear cookies first)

**Expected:** `401 Unauthorized`

---

### TC-17: Forgot Password

**Request:** POST `{{BASE_URL}}/auth/forgot-password`

```json
{ "email": "{{TEST_EMAIL}}" }
```

**Expected:** `200 OK` — Same response regardless of whether email exists.

---

### TC-18: Reset Password — Valid OTP

**Request:** POST `{{BASE_URL}}/auth/reset-password`

```json
{
  "email": "{{TEST_EMAIL}}",
  "otp": "{{OTP}}",
  "newPassword": "NewTestPass2",
  "confirmPassword": "NewTestPass2"
}
```

**Expected:** `200 OK`

**Tests:**
```javascript
pm.test("Status 200", () => pm.response.to.have.status(200));
pm.test("Refresh cookie cleared", () => {
    // After password reset, sessions are invalidated
    pm.environment.unset('ACCESS_TOKEN');
});
```

---

### TC-19: Reset Password — Mismatched Confirm Password

```json
{
  "newPassword": "NewTestPass2",
  "confirmPassword": "DifferentPass3"
}
```

**Expected:** `400 Bad Request` — `confirmPassword` field error.

---

### TC-20: Change Password

**Request:** PATCH `{{BASE_URL}}/auth/change-password`
**Headers:** `Authorization: Bearer {{ACCESS_TOKEN}}`

```json
{
  "currentPassword": "NewTestPass2",
  "newPassword": "AnotherPass3",
  "confirmPassword": "AnotherPass3"
}
```

**Expected:** `200 OK`

---

### TC-21: Change Password — Wrong Current Password

```json
{
  "currentPassword": "WrongPass9",
  "newPassword": "AnotherPass3",
  "confirmPassword": "AnotherPass3"
}
```

**Expected:** `400 Bad Request` — "Current password is incorrect."

---

### TC-22: Logout

**Request:** POST `{{BASE_URL}}/auth/logout`
**Headers:** `Authorization: Bearer {{ACCESS_TOKEN}}`

**Expected:** `200 OK`

**Tests:**
```javascript
pm.test("Status 200", () => pm.response.to.have.status(200));
pm.test("Refresh cookie cleared", () => {
    pm.environment.unset('ACCESS_TOKEN');
});
// Verify token is now invalid
```

---

### TC-23: Rate Limit Trigger

Send 11 POST requests to `/auth/login` rapidly.

**Expected:** 11th request returns `429 Too Many Requests`.

**Tests:**
```javascript
pm.test("Status 429", () => pm.response.to.have.status(429));
pm.test("Rate limit headers present", () => {
    pm.expect(pm.response.headers.get('RateLimit-Limit')).to.exist;
    pm.expect(pm.response.headers.get('RateLimit-Remaining')).to.exist;
});
```

---

### TC-24: Unauthorized Role Access

**Request:** GET `{{BASE_URL}}/auth/me` with a valid FARMER token, then call an
admin-only endpoint (will be available in Sprint 4).

**Expected:** `403 Forbidden`

---

## Test Execution Order

```
1. TC-01  Register valid
2. TC-02  Register duplicate
3. TC-03  Register invalid password
4. TC-04  Register invalid role
5. TC-05  Register invalid phone
6. TC-06  Verify email valid          ← needs real OTP from email
7. TC-07  Verify email wrong OTP
8. TC-09  Login valid
9. TC-10  Login wrong password
10. TC-11 Login unknown email
11. TC-12 Get me valid token
12. TC-13 Get me no token
13. TC-15 Refresh token
14. TC-16 Refresh no cookie
15. TC-17 Forgot password
16. TC-18 Reset password              ← needs real OTP from email
17. TC-20 Change password
18. TC-21 Change password wrong current
19. TC-22 Logout
20. TC-23 Rate limit
```

# AgriMove API — User Module
## Complete API Reference

Base URL: `/api/v1/users`  
All endpoints require `Authorization: Bearer <accessToken>` unless noted.

---

## Endpoints

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/me` | Any | Get own full profile |
| PATCH | `/me` | Any | Update fullName and/or phone |
| PATCH | `/me/avatar` | Any | Upload/replace profile picture |
| PATCH | `/me/password` | Any | Change password |
| PATCH | `/me/address` | Any | Update embedded address |
| PATCH | `/me/notification-preferences` | Any | Update email notification toggles |
| GET | `/:id` | Any | Get user by ID (role-based projection) |
| GET | `/` | ADMIN/SUPER_ADMIN | Paginated user list |
| PATCH | `/:id/status` | ADMIN/SUPER_ADMIN | Change user account status |
| DELETE | `/:id` | ADMIN/SUPER_ADMIN | Soft-delete user account |

---

### GET /api/v1/users/me

Returns the authenticated user's full profile.

**Response 200:**
```json
{
  "success": true,
  "message": "Profile fetched successfully.",
  "data": {
    "user": {
      "_id": "...",
      "fullName": "Ramesh Kumar",
      "email": "ramesh@example.com",
      "phone": "9876543210",
      "role": "FARMER",
      "status": "ACTIVE",
      "avatar": { "url": "", "publicId": "" },
      "address": { "street": "", "city": "", "state": "", "pinCode": "" },
      "notificationPreferences": {
        "emailOnStatusChange": true,
        "emailOnInvoice": true,
        "emailOnAnnouncement": true
      },
      "createdAt": "2026-01-01T00:00:00.000Z"
    }
  }
}
```

**Never returned:** password, refreshTokens, OTPs, password reset tokens.

---

### PATCH /api/v1/users/me

Updates `fullName` and/or `phone`.

**Request:**
```json
{ "fullName": "Ramesh Kumar Patel" }
```

**Validation:**
- `fullName`: 2–100 chars, letters/spaces/dots/apostrophes only (optional)
- `phone`: 10-digit Indian mobile (optional)
- Unknown fields rejected (Zod strict)

---

### PATCH /api/v1/users/me/password

Changes the authenticated user's password. Requires the current password.
All active sessions are terminated after a successful change.

**Request:**
```json
{
  "currentPassword": "OldPass1",
  "newPassword": "NewPass2",
  "confirmPassword": "NewPass2"
}
```

**Errors:**
- `400` — Current password incorrect
- `400` — Passwords don't match
- `400` — New password same as current

---

### PATCH /api/v1/users/me/address

Updates the embedded address document.

**Request:**
```json
{
  "street": "12 Farm Road",
  "city": "Nashik",
  "state": "Maharashtra",
  "pinCode": "422001"
}
```

---

### GET /api/v1/users/:id

Returns user by ID. Projection differs by caller role:
- **Admin/Self** → Full profile (minus sensitive fields)
- **Others** → Public fields only: `fullName`, `role`, `status`, `avatar`, `address`, `createdAt`

---

### GET /api/v1/users (Admin only)

Paginated user list with optional filters.

**Query params:**
- `page` (default: 1)
- `limit` (default: 10, max: 100)
- `role` — filter by role enum
- `status` — filter by account status
- `search` — full-text search on name, email, phone

---

### PATCH /api/v1/users/:id/status (Admin only)

Changes a user's account status.

**Request:**
```json
{ "status": "SUSPENDED", "reason": "Violation of terms" }
```

Valid statuses: `ACTIVE`, `INACTIVE`, `SUSPENDED`

---

### DELETE /api/v1/users/:id (Admin only)

Soft-deletes a user account. Sets `isDeleted: true`, `status: INACTIVE`.
The user document is never physically removed.

**Note:** Super Admin accounts cannot be deleted. Only Super Admin can delete another Super Admin.

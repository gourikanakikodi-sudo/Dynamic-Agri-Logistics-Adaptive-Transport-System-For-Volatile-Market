'use strict';

/**
 * UserRepository — PostgreSQL data-access layer for users.
 *
 * This is the SINGLE point of contact between application logic and the
 * users / user_refresh_tokens / user_fcm_tokens tables.
 *
 * Design rules:
 *   - Every method returns plain JS objects (never pg Row instances).
 *   - DB column names (snake_case) are mapped to application field names
 *     (camelCase) matching the former Mongoose document shape so that all
 *     callers require zero changes to how they read returned objects.
 *   - Sensitive fields (password_hash, otp hashes, refresh-token hashes)
 *     are EXCLUDED from the default column list and must be explicitly
 *     requested via the options parameter.
 *   - All writes use parameterized queries — no string interpolation.
 *   - Soft-delete is enforced by default on every SELECT (WHERE is_deleted = FALSE).
 *   - The 5-session refresh-token cap is enforced inside addRefreshToken().
 */

const { pgPool } = require('../../../src/config/postgres');
const bcrypt      = require('bcryptjs');
const config      = require('../../../src/config/env');

// ─── Column lists ─────────────────────────────────────────────────────────────

/** Safe columns returned on every normal query (no secrets). */
const SAFE_COLS = `
  id, full_name, email, phone, role, status,
  is_email_verified,
  avatar_url, avatar_public_id,
  address_street, address_city, address_state, address_pin_code,
  address_lng, address_lat,
  notif_email_status, notif_email_invoice, notif_email_announce,
  last_login_at, login_count,
  is_deleted, deleted_at,
  created_at, updated_at
`;

/** Columns added when +refreshTokens is needed (handled via child table). */
// Refresh tokens live in user_refresh_tokens — fetched separately.

/** All OTP / brute-force columns (select: false equivalent). */
const OTP_COLS = `
  email_otp_hash, email_otp_expiry,
  password_reset_otp_hash, password_reset_otp_expiry,
  email_otp_attempts, password_otp_attempts, otp_locked_until
`;

// ─── Row → Application object mapping ────────────────────────────────────────

/**
 * Map a database row (snake_case) to the application-level object shape
 * (camelCase) that matches what the former Mongoose User document produced.
 *
 * The `_id` field alias ensures all existing callers that read `user._id`
 * still work without modification.
 */
const rowToUser = (row) => {
  if (!row) {return null;}
  return {
    // Primary identifier — expose as both `id` and `_id` for compatibility
    _id:  row.id,
    id:   row.id,

    fullName:        row.full_name,
    email:           row.email,
    phone:           row.phone,
    role:            row.role,
    status:          row.status,
    isEmailVerified: row.is_email_verified,

    // Avatar (matches Mongoose embedded sub-doc shape)
    avatar: {
      url:      row.avatar_url      || '',
      publicId: row.avatar_public_id || '',
    },

    // Address (matches Mongoose embedded sub-doc shape)
    address: {
      street:  row.address_street  || '',
      city:    row.address_city    || '',
      state:   row.address_state   || '',
      pinCode: row.address_pin_code || '',
      // Coordinates only present when both lng+lat are non-null
      ...(row.address_lng !== null && row.address_lng !== undefined && row.address_lat !== null && row.address_lat !== undefined
        ? { coordinates: { type: 'Point', coordinates: [row.address_lng, row.address_lat] } }
        : {}),
    },

    // Notification preferences (flattened in DB, nested in app)
    notificationPreferences: {
      emailOnStatusChange: row.notif_email_status,
      emailOnInvoice:      row.notif_email_invoice,
      emailOnAnnouncement: row.notif_email_announce,
    },

    lastLoginAt: row.last_login_at,
    loginCount:  row.login_count   || 0,

    isDeleted: row.is_deleted,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,

    // Sensitive fields — only present when explicitly selected
    ...(row.password_hash !== undefined   ? { password: row.password_hash }         : {}),
    ...(row.email_otp_hash !== undefined  ? {
          emailVerificationOTP:       row.email_otp_hash,
          emailVerificationOTPExpiry: row.email_otp_expiry,
          emailOTPAttempts:           row.email_otp_attempts   || 0,
          otpLockedUntil:             row.otp_locked_until     || null,
        } : {}),
    ...(row.password_reset_otp_hash !== undefined ? {
          passwordResetOTP:       row.password_reset_otp_hash,
          passwordResetOTPExpiry: row.password_reset_otp_expiry,
          passwordOTPAttempts:    row.password_otp_attempts || 0,
          otpLockedUntil:         row.otp_locked_until      || null,
        } : {}),
  };
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Build a toSafeObject()-compatible plain object (strips sensitive fields). */
const toSafeObject = (user) => {
  const { toSafeUser } = require('../../utils/safeUser');
  return toSafeUser(user);
};

/** Attach helper methods that Mongoose documents used to have. */
const hydrate = (user) => {
  if (!user) {return null;}
  user.toSafeObject = () => toSafeObject(user);
  user.comparePassword = async (candidate) => {
    if (!user.password) {throw new Error('password not selected');}
    return bcrypt.compare(candidate, user.password);
  };
  return user;
};

// ─── READ ─────────────────────────────────────────────────────────────────────

/**
 * Find one user by email.
 * @param {string} email
 * @param {object} [opts]
 * @param {boolean} [opts.withPassword]    include password_hash
 * @param {boolean} [opts.withOTP]         include email/password OTP fields
 * @param {boolean} [opts.withPasswordOTP] include password-reset OTP fields
 * @param {boolean} [opts.includeSoftDeleted] bypass is_deleted filter
 */
// Keep historic identities for foreign keys but exclude them from sign-in and management.
const activeRoles = "role IN ('FARMER','DRIVER','AGENT','ADMIN','LOGISTICS_PROVIDER','SUPER_ADMIN')";
const findByEmail = async (email, opts = {}) => {
  const cols = _buildCols(opts);
  const whereParts = [activeRoles, 'LOWER(email) = LOWER($1)'];
  if (!opts.includeSoftDeleted) {whereParts.push('is_deleted = FALSE');}
  const { rows } = await pgPool.query(
    `SELECT ${cols} FROM users WHERE ${whereParts.join(' AND ')} LIMIT 1`,
    [email]
  );
  return hydrate(rowToUser(rows[0]));
};

/**
 * Find one user by id.
 * @param {string} id  UUID
 * @param {object} [opts]  same as findByEmail
 */
const findById = async (id, opts = {}) => {
  const cols = _buildCols(opts);
  const whereParts = [activeRoles, 'id = $1'];
  if (!opts.includeSoftDeleted) {whereParts.push('is_deleted = FALSE');}
  const { rows } = await pgPool.query(
    `SELECT ${cols} FROM users WHERE ${whereParts.join(' AND ')} LIMIT 1`,
    [id]
  );
  return hydrate(rowToUser(rows[0]));
};

/**
 * Find one user by phone.
 */
const findByPhone = async (phone, opts = {}) => {
  const cols = _buildCols(opts);
  const { rows } = await pgPool.query(
    `SELECT ${cols} FROM users WHERE phone = $1 AND ${activeRoles} AND is_deleted = FALSE LIMIT 1`,
    [phone]
  );
  return hydrate(rowToUser(rows[0]));
};

/**
 * Check existence only (no data returned — cheaper than findByEmail).
 */
const existsByEmail = async (email) => {
  const { rows } = await pgPool.query(
    'SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) AND is_deleted = FALSE LIMIT 1',
    [email]
  );
  return rows.length > 0;
};

const existsByPhone = async (phone, excludeId = null) => {
  if (excludeId) {
    const { rows } = await pgPool.query(
      'SELECT 1 FROM users WHERE phone = $1 AND id <> $2 AND is_deleted = FALSE LIMIT 1',
      [phone, excludeId]
    );
    return rows.length > 0;
  }
  const { rows } = await pgPool.query(
    'SELECT 1 FROM users WHERE phone = $1 AND is_deleted = FALSE LIMIT 1',
    [phone]
  );
  return rows.length > 0;
};

/**
 * Paginated user list (admin).
 * @param {object} params
 */
const listUsers = async ({ page = 1, limit = 10, sort = 'created_at', order = 'desc', role, status, search } = {}) => {
  const offset = (page - 1) * limit;
  const conditions = [activeRoles, 'is_deleted = FALSE'];
  const params = [];
  let pi = 1;

  if (role)   { conditions.push(`role = $${pi++}`);   params.push(role); }
  if (status) { conditions.push(`status = $${pi++}`); params.push(status); }
  if (search) {
    conditions.push(`(full_name ILIKE $${pi} OR email ILIKE $${pi} OR phone ILIKE $${pi})`);
    params.push(`%${search}%`);
    pi++;
  }

  const where = conditions.join(' AND ');
  // Whitelist allowed sort columns to prevent injection
  const sortCol  = ['created_at','updated_at','full_name','email','role','status'].includes(sort) ? sort : 'created_at';
  const sortDir  = order === 'asc' ? 'ASC' : 'DESC';

  const dataQ  = `SELECT ${SAFE_COLS} FROM users WHERE ${where} ORDER BY ${sortCol} ${sortDir} LIMIT $${pi} OFFSET $${pi+1}`;
  const countQ = `SELECT COUNT(*) FROM users WHERE ${where}`;

  const [dataRes, countRes] = await Promise.all([
    pgPool.query(dataQ,  [...params, limit, offset]),
    pgPool.query(countQ, params),
  ]);

  const total      = parseInt(countRes.rows[0].count, 10);
  const totalPages = Math.ceil(total / limit);

  return {
    data: dataRes.rows.map(r => hydrate(rowToUser(r))),
    pagination: {
      currentPage:  page,
      totalPages,
      totalRecords: total,
      limit,
      hasNextPage:  page < totalPages,
      hasPrevPage:  page > 1,
    },
  };
};

// ─── CREATE ───────────────────────────────────────────────────────────────────

/**
 * Create a new user row.
 * `password` must already be bcrypt-hashed by the caller.
 */
const create = async ({
  fullName, email, phone, passwordHash, role,
  status = 'PENDING_VERIFICATION',
  isEmailVerified = false,
  emailOtpHash, emailOtpExpiry,
}) => {
  const { rows } = await pgPool.query(
    `INSERT INTO users (
       full_name, email, phone, password_hash, role, status,
       is_email_verified, email_otp_hash, email_otp_expiry
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING ${SAFE_COLS}`,
    [
      fullName, email.toLowerCase().trim(), phone, passwordHash, role, status,
      isEmailVerified,
      emailOtpHash   || null,
      emailOtpExpiry || null,
    ]
  );
  return hydrate(rowToUser(rows[0]));
};

/** Update credentials only while an account is still awaiting email verification. */
const updatePendingRegistration = async (id, {
  fullName, phone, passwordHash, role, emailOtpHash, emailOtpExpiry,
}) => {
  const { rows } = await pgPool.query(
    `UPDATE users
     SET full_name = $2, phone = $3, password_hash = $4, role = $5,
         email_otp_hash = $6, email_otp_expiry = $7,
         email_otp_attempts = 0, otp_locked_until = NULL,
         updated_at = NOW()
     WHERE id = $1 AND is_email_verified = FALSE
       AND status = 'PENDING_VERIFICATION' AND is_deleted = FALSE
     RETURNING ${SAFE_COLS}`,
    [id, fullName, phone, passwordHash, role, emailOtpHash, emailOtpExpiry]
  );
  return hydrate(rowToUser(rows[0]));
};

// ─── UPDATE (partial field updates) ──────────────────────────────────────────

/**
 * Generic partial update by id.
 * Only the provided fields are updated — all others are left unchanged.
 * @param {string} id  UUID
 * @param {object} fields  map of db column → value
 * @param {boolean} [returnUser=false]  if true, return updated user row
 */
const updateById = async (id, fields, returnUser = false) => {
  const keys   = Object.keys(fields);
  if (keys.length === 0) {return returnUser ? await findById(id) : null;}

  const setClauses = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  const values     = keys.map(k => fields[k]);

  const sql = returnUser
    ? `UPDATE users SET ${setClauses}, updated_at = NOW() WHERE id = $1 AND is_deleted = FALSE RETURNING ${SAFE_COLS}`
    : `UPDATE users SET ${setClauses}, updated_at = NOW() WHERE id = $1 AND is_deleted = FALSE`;

  const { rows } = await pgPool.query(sql, [id, ...values]);
  return returnUser ? hydrate(rowToUser(rows[0])) : null;
};

// ── Convenience wrappers (map camelCase → snake_case for callers) ─────────────

const activateAccount = (id) =>
  updateById(id, {
    is_email_verified: true,
    status:            'ACTIVE',
    email_otp_hash:    null,
    email_otp_expiry:  null,
    email_otp_attempts: 0,
    otp_locked_until:  null,
    last_login_at:     new Date(),
  });

/** Full activation (clears OTP, sets active, bumps login stats). */
const activateAndLogin = async (id) => {
  const { rows } = await pgPool.query(
    `UPDATE users
     SET is_email_verified = TRUE,
         status = 'ACTIVE',
         email_otp_hash = NULL,
         email_otp_expiry = NULL,
         email_otp_attempts = 0,
         otp_locked_until = NULL,
         last_login_at = NOW(),
         login_count = login_count + 1,
         updated_at = NOW()
     WHERE id = $1 AND is_deleted = FALSE
     RETURNING ${SAFE_COLS}`,
    [id]
  );
  return hydrate(rowToUser(rows[0]));
};

const setEmailOTP = (id, { otpHash, otpExpiry }) =>
  updateById(id, {
    email_otp_hash:     otpHash,
    email_otp_expiry:   otpExpiry,
    email_otp_attempts: 0,
    otp_locked_until:   null,
  });

const clearEmailOTP = (id) =>
  updateById(id, {
    email_otp_hash:     null,
    email_otp_expiry:   null,
    email_otp_attempts: 0,
    otp_locked_until:   null,
  });

const setPasswordResetOTP = (id, { otpHash, otpExpiry }) =>
  updateById(id, {
    password_reset_otp_hash:    otpHash,
    password_reset_otp_expiry:  otpExpiry,
    password_otp_attempts:      0,
    otp_locked_until:           null,
  });

const clearPasswordResetOTP = (id) =>
  updateById(id, {
    password_reset_otp_hash:    null,
    password_reset_otp_expiry:  null,
    password_otp_attempts:      0,
    otp_locked_until:           null,
  });

/** Update password_hash, clear all sessions, clear reset OTP. */
const setNewPassword = async (id, newPasswordHash) => {
  await pgPool.query(
    `UPDATE users
     SET password_hash = $2,
         password_reset_otp_hash = NULL,
         password_reset_otp_expiry = NULL,
         password_otp_attempts = 0,
         otp_locked_until = NULL,
         updated_at = NOW()
     WHERE id = $1 AND is_deleted = FALSE`,
    [id, newPasswordHash]
  );
  // Revoke all refresh tokens (all sessions) — mirrors Mongoose refreshTokens = []
  await pgPool.query('DELETE FROM user_refresh_tokens WHERE user_id = $1', [id]);
};

/** Record a login — bump login_count, set last_login_at. */
const recordLogin = async (id) =>
  pgPool.query(
    `UPDATE users SET last_login_at = NOW(), login_count = login_count + 1, updated_at = NOW()
     WHERE id = $1 AND is_deleted = FALSE`,
    [id]
  );

/**
 * Atomically increment an OTP attempt counter.
 * If the new count reaches maxAttempts, also set otp_locked_until.
 * Returns the new attempt count.
 * @param {string} id
 * @param {'email_otp_attempts'|'password_otp_attempts'} col
 */
const incrementOTPAttempts = async (id, col) => {
  const maxAttempts  = config.otp.maxAttempts;
  const lockDuration = config.otp.lockMinutes;

  const { rows } = await pgPool.query(
    `UPDATE users
     SET ${col} = ${col} + 1,
         otp_locked_until = CASE
           WHEN (${col} + 1) >= $2
           THEN NOW() + ($3 || ' minutes')::INTERVAL
           ELSE otp_locked_until
         END,
         updated_at = NOW()
     WHERE id = $1 AND is_deleted = FALSE
     RETURNING ${col}, otp_locked_until`,
    [id, maxAttempts, lockDuration]
  );
  return rows[0] ? rows[0][col] : 0;
};

// ─── Profile updates (user.service.js wrappers) ───────────────────────────────

const updateProfile = async (id, { fullName, phone }) => {
  const fields = {};
  if (fullName !== undefined) {fields.full_name = fullName;}
  if (phone    !== undefined) {fields.phone     = phone;}
  return updateById(id, fields, true);
};

const updateAvatar = async (id, { url, publicId }) =>
  updateById(id, { avatar_url: url, avatar_public_id: publicId }, true);

const updateAddress = async (id, { street, city, state, pinCode, coordinates }) => {
  const fields = {};
  if (street   !== undefined) {fields.address_street   = street;}
  if (city     !== undefined) {fields.address_city     = city;}
  if (state    !== undefined) {fields.address_state    = state;}
  if (pinCode  !== undefined) {fields.address_pin_code = pinCode;}
  if (coordinates) {
    // GeoJSON { type:'Point', coordinates:[lng,lat] }
    fields.address_lng = coordinates.coordinates?.[0] ?? null;
    fields.address_lat = coordinates.coordinates?.[1] ?? null;
  }
  return updateById(id, fields, true);
};

const updateNotificationPrefs = async (id, { emailOnStatusChange, emailOnInvoice, emailOnAnnouncement }) => {
  const fields = {};
  if (emailOnStatusChange  !== undefined) {fields.notif_email_status   = emailOnStatusChange;}
  if (emailOnInvoice       !== undefined) {fields.notif_email_invoice  = emailOnInvoice;}
  if (emailOnAnnouncement  !== undefined) {fields.notif_email_announce = emailOnAnnouncement;}
  return updateById(id, fields, true);
};

const updateStatus = async (id, status) =>
  updateById(id, { status }, true);

const softDelete = async (id) =>
  updateById(id, { is_deleted: true, deleted_at: new Date(), status: 'INACTIVE' });

// ─── REFRESH TOKENS ───────────────────────────────────────────────────────────

const MAX_SESSIONS = 5;

/**
 * Add a hashed refresh token for a user.
 * Enforces the 5-session cap by deleting the oldest rows if needed.
 */
const addRefreshToken = async (userId, tokenHash) => {
  // Count existing tokens
  const { rows: countRows } = await pgPool.query(
    'SELECT COUNT(*) FROM user_refresh_tokens WHERE user_id = $1',
    [userId]
  );
  const count = parseInt(countRows[0].count, 10);

  // If at capacity, remove the oldest (FIFO)
  if (count >= MAX_SESSIONS) {
    await pgPool.query(
      `DELETE FROM user_refresh_tokens
       WHERE id IN (
         SELECT id FROM user_refresh_tokens
         WHERE user_id = $1
         ORDER BY created_at ASC
         LIMIT $2
       )`,
      [userId, count - MAX_SESSIONS + 1]
    );
  }

  await pgPool.query(
    'INSERT INTO user_refresh_tokens (user_id, token_hash) VALUES ($1, $2)',
    [userId, tokenHash]
  );
};

/** Get all refresh token hashes for a user (for rotation / reuse detection). */
const getRefreshTokens = async (userId) => {
  const { rows } = await pgPool.query(
    'SELECT id, token_hash, created_at FROM user_refresh_tokens WHERE user_id = $1 ORDER BY created_at ASC',
    [userId]
  );
  return rows;
};

/** Remove a specific refresh token row by its DB id. */
const removeRefreshTokenById = async (tokenRowId) => {
  await pgPool.query('DELETE FROM user_refresh_tokens WHERE id = $1', [tokenRowId]);
};

/** Clear all refresh tokens for a user (logout-all, password reset). */
const clearAllRefreshTokens = async (userId) => {
  await pgPool.query('DELETE FROM user_refresh_tokens WHERE user_id = $1', [userId]);
};

// ─── FCM TOKENS ───────────────────────────────────────────────────────────────

/** Get all FCM tokens for a user. */
const getFcmTokens = async (userId) => {
  const { rows } = await pgPool.query(
    'SELECT id, token, platform, updated_at FROM user_fcm_tokens WHERE user_id = $1',
    [userId]
  );
  return rows.map(r => ({ token: r.token, platform: r.platform, updatedAt: r.updated_at }));
};

/**
 * Register / refresh a device FCM token (upsert pattern).
 * Removes any existing row with the same token, then inserts fresh.
 */
const upsertFcmToken = async (userId, { token, platform }) => {
  // Remove existing entry with this exact token (any user)
  await pgPool.query('DELETE FROM user_fcm_tokens WHERE user_id = $1 AND token = $2', [userId, token]);
  await pgPool.query(
    'INSERT INTO user_fcm_tokens (user_id, token, platform, updated_at) VALUES ($1, $2, $3, NOW())',
    [userId, token, platform || null]
  );
};

/** Remove a specific FCM token for a user. */
const removeFcmToken = async (userId, token) => {
  await pgPool.query(
    'DELETE FROM user_fcm_tokens WHERE user_id = $1 AND token = $2',
    [userId, token]
  );
};

/** Remove multiple stale FCM tokens by token value (used after failed sends). */
const removeStaleFcmTokens = async (userId, tokens) => {
  if (!tokens || tokens.length === 0) {return;}
  // Use ANY for array membership
  await pgPool.query(
    'DELETE FROM user_fcm_tokens WHERE user_id = $1 AND token = ANY($2::text[])',
    [userId, tokens]
  );
};

// ─── Private helper ───────────────────────────────────────────────────────────

const _buildCols = (opts) => {
  let cols = SAFE_COLS;
  if (opts.withPassword)    {cols += ', password_hash';}
  if (opts.withOTP)         {cols += `, ${OTP_COLS}`;}
  if (opts.withPasswordOTP) {cols += `, ${OTP_COLS}`;}
  return cols;
};

// ─── Exports ──────────────────────────────────────────────────────────────────

module.exports = {
  // Read
  findByEmail,
  findById,
  findByPhone,
  existsByEmail,
  existsByPhone,
  listUsers,

  // Create
  create,
  updatePendingRegistration,

  // Update
  updateById,
  activateAccount,
  activateAndLogin,
  setEmailOTP,
  clearEmailOTP,
  setPasswordResetOTP,
  clearPasswordResetOTP,
  setNewPassword,
  recordLogin,
  incrementOTPAttempts,
  updateProfile,
  updateAvatar,
  updateAddress,
  updateNotificationPrefs,
  updateStatus,
  softDelete,

  // Refresh tokens
  addRefreshToken,
  getRefreshTokens,
  removeRefreshTokenById,
  clearAllRefreshTokens,

  // FCM tokens
  getFcmTokens,
  upsertFcmToken,
  removeFcmToken,
  removeStaleFcmTokens,

  // Helpers
  toSafeObject,
};

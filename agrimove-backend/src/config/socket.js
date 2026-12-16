'use strict';

/**
 * Socket.IO Authentication & Room Management
 *
 * Security model:
 *   1. Client sends JWT in handshake auth: { auth: { token: '<accessToken>' } }
 *   2. Socket.IO middleware verifies the token BEFORE the connection is accepted.
 *   3. If invalid/missing, the connection is rejected with a clear error.
 *   4. On success, socket.user is populated from the DB (live status check).
 *   5. The server joins the user to their private room automatically.
 *   6. Clients NEVER supply a userId — it is always derived from the verified JWT.
 *   7. Users cannot join another user's private room.
 *
 * Room naming convention:
 *   user:{userId}        → Private room for user-specific events (notifications, shipment updates)
 *   shipment:{shipmentId}→ (Sprint 5) Shared room for shipment stakeholders
 *
 * Client-side usage (React):
 *   const socket = io(SOCKET_URL, { auth: { token: accessToken } });
 *
 * DEF-002 fix (Step 5C migration):
 *   Replaced Mongoose User.findById() with UserRepository.findById() so that
 *   Socket.IO authenticates against the PostgreSQL users table, not MongoDB.
 *   No fallback to MongoDB — a missing PG record is treated as "user not found."
 */

const { verifyToken } = require('../utils/generateTokens');
const UserRepo = require('../db/repositories/user.repository');
const logger = require('./logger');

// ─── Server instance registry ────────────────────────────────────────────────
// initSocketIO stores the bound server; getIO() lets services emit to user
// rooms without threading the io instance through every request.
let ioInstance = null;

/** Returns the initialised Socket.IO server, or null before startup. */
const getIO = () => ioInstance;

/**
 * Initialise Socket.IO with authentication middleware and connection handlers.
 *
 * @param {import('socket.io').Server} io
 */
const initSocketIO = (io) => {
  ioInstance = io;

  // ─── Authentication Middleware ─────────────────────────────────────────────
  // Runs on every new connection BEFORE the 'connection' event fires.
  // Calling next(new Error(...)) rejects the connection and sends the error
  // to the client. Never include sensitive details in the error message.
  io.use(async (socket, next) => {
    try {
      // ── 1. Extract token ────────────────────────────────────────────────────
      // Socket.IO clients send auth via: io(url, { auth: { token: '...' } })
      // We also support the legacy query param for backward compatibility:
      // io(url, { query: { token: '...' } })
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.query?.token;

      if (!token) {
        return next(new Error('Authentication required. No token provided.'));
      }

      // ── 2. Verify JWT signature + expiry + type ─────────────────────────────
      let decoded;
      try {
        decoded = verifyToken(token, 'access');
      } catch (jwtErr) {
        // Return generic message — do not expose JWT internals
        if (jwtErr.name === 'TokenExpiredError') {
          return next(new Error('Token expired. Please refresh your session.'));
        }
        return next(new Error('Invalid token. Authentication failed.'));
      }

      // ── 3. Fetch live user from PostgreSQL ───────────────────────────────────
      // UserRepo.findById() applies WHERE id = $1 AND is_deleted = FALSE, so a
      // soft-deleted user returns null and is treated as "not found" below.
      // This also ensures status changes (suspend, deactivate) take effect
      // immediately without waiting for the JWT to expire.
      //
      // UserRepo.findById() default call returns SAFE_COLS which includes:
      //   _id, id, fullName, email, phone, role, status,
      //   isEmailVerified, isDeleted, avatar, address,
      //   notificationPreferences, lastLoginAt, loginCount,
      //   createdAt, updatedAt
      // All fields previously selected with Mongoose are present.
      const user = await UserRepo.findById(decoded.sub);

      if (!user) {
        // Covers both "no such user" and soft-deleted users (filtered by repo)
        return next(new Error('User account not found.'));
      }

      if (user.status === 'SUSPENDED') {
        return next(new Error('Account suspended. Connection refused.'));
      }

      if (user.status === 'INACTIVE') {
        return next(new Error('Account inactive. Connection refused.'));
      }

      if (!user.isEmailVerified) {
        return next(new Error('Email not verified. Connection refused.'));
      }

      // ── 4. Attach user to socket ─────────────────────────────────────────────
      // From this point, socket.user is the authoritative identity.
      // Controllers/services that emit events should use this, never a client-supplied ID.
      socket.user = user;

      next();
    } catch (err) {
      logger.error(`Socket.IO auth middleware error: ${err.message}`);
      return next(new Error('Authentication error.'));
    }
  });

  // ─── Connection Handler ────────────────────────────────────────────────────
  io.on('connection', (socket) => {
    const { _id: userId, role } = socket.user;

    logger.info(`Socket connected: ${socket.id} | User: ${userId} | Role: ${role}`);

    // ── 5. Auto-join private user room ─────────────────────────────────────────
    // The server joins the room — the client never requests a specific room.
    // This prevents any user from joining another user's private room.
    const privateRoom = `user:${userId}`;
    socket.join(privateRoom);
    logger.info(`Socket ${socket.id} joined private room: ${privateRoom}`);

    // ── 6. Emit confirmation to the client ──────────────────────────────────────
    // Tells the client: "You are authenticated and your room is ready."
    socket.emit('authenticated', {
      userId:  userId.toString(),
      role,
      message: 'Socket authenticated successfully.',
    });

    // ── 7. Disconnect handler ───────────────────────────────────────────────────
    socket.on('disconnect', (reason) => {
      logger.info(`Socket disconnected: ${socket.id} | User: ${userId} | Reason: ${reason}`);
    });

    // ── 8. Error handler ───────────────────────────────────────────────────────
    socket.on('error', (err) => {
      // Log with userId context for tracing
      logger.error(`Socket error on ${socket.id} (User: ${userId}): ${err.message}`);
    });

    // ── 9. Reject any client-initiated room join attempts ──────────────────────
    // Remove the old insecure 'join' event handler entirely.
    // If a client emits 'join', ignore it silently — do not join any room.
    // No handler is registered, so the event is dropped.
  });
};

module.exports = { initSocketIO, getIO };

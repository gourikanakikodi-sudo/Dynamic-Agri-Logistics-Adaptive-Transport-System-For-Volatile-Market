'use strict';

/**
 * Environment Configuration Module
 *
 * Central source of truth for all environment variables.
 * Validates required vars at startup — the server will refuse to start
 * if a required variable is missing, preventing mysterious runtime failures.
 */

const dotenv = require('dotenv');
dotenv.config();

// ─── Required variables — app cannot start without these ──────────────────────
const REQUIRED_VARS = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'SMTP_USER',
  'SMTP_PASS',
];

// PostgreSQL: at least one of DATABASE_URL or PG_HOST must be present
const hasPgConfig =
  process.env.DATABASE_URL || process.env.PG_HOST;
if (!hasPgConfig) {
  // eslint-disable-next-line no-console
  console.error('[Config] FATAL: PostgreSQL not configured. Set PG_HOST (and PG_PASSWORD) or DATABASE_URL.');
  process.exit(1);
}

const missing = REQUIRED_VARS.filter((key) => !process.env[key]);
if (missing.length > 0) {
  // eslint-disable-next-line no-console
  console.error(`[Config] FATAL: Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

// ─── Validate JWT secrets are long enough to be secure ────────────────────────
if (process.env.JWT_ACCESS_SECRET.length < 32) {
  // eslint-disable-next-line no-console
  console.error('[Config] FATAL: JWT_ACCESS_SECRET must be at least 32 characters');
  process.exit(1);
}
if (process.env.JWT_REFRESH_SECRET.length < 32) {
  // eslint-disable-next-line no-console
  console.error('[Config] FATAL: JWT_REFRESH_SECRET must be at least 32 characters');
  process.exit(1);
}

const config = {
  server: {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.PORT, 10) || 5000,
    clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
    allowedOrigins: (process.env.ADDITIONAL_ORIGINS || '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    isDev: process.env.NODE_ENV === 'development',
    isProd: process.env.NODE_ENV === 'production',
  },

  db: {
    // Removed: MongoDB / Mongoose is no longer used.
    // PostgreSQL connection is configured via PG_* env vars in src/config/postgres.js.
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },

  bcrypt: {
    saltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12,
  },

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },

  email: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.EMAIL_FROM || 'AgriMove <noreply@agrimove.in>',
  },

  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000, // 15 min
    max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 100,
    authMax: parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || 10,
    // Relaxed limits for localhost demos. The middleware always selects the
    // strict max/authMax values whenever NODE_ENV=production.
    devMax: parseInt(process.env.RATE_LIMIT_DEV_MAX, 10) || 5000,
    devAuthMax: parseInt(process.env.AUTH_RATE_LIMIT_DEV_MAX, 10) || 300,
  },

  otp: {
    expiryMinutes:  parseInt(process.env.OTP_EXPIRY_MINUTES, 10)  || 10,
    maxAttempts:    parseInt(process.env.OTP_MAX_ATTEMPTS, 10)    || 5,
    lockMinutes:    parseInt(process.env.OTP_LOCK_MINUTES, 10)    || 15,
  },
};

module.exports = config;

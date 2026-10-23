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
  'MONGODB_URI',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'SMTP_USER',
  'SMTP_PASS',
];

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
    // Additional CORS origins (comma-separated). Merged with CLIENT_URL automatically.
    // Example: ADDITIONAL_ORIGINS=http://localhost:3000,https://staging.agrimove.in
    allowedOrigins: (process.env.ADDITIONAL_ORIGINS || '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    isDev: process.env.NODE_ENV === 'development',
    isProd: process.env.NODE_ENV === 'production',
  },

  db: {
    uri: process.env.MONGODB_URI,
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
  },

  otp: {
    expiryMinutes:  parseInt(process.env.OTP_EXPIRY_MINUTES, 10)  || 10,
    maxAttempts:    parseInt(process.env.OTP_MAX_ATTEMPTS, 10)    || 5,
    lockMinutes:    parseInt(process.env.OTP_LOCK_MINUTES, 10)    || 15,
  },
};

module.exports = config;

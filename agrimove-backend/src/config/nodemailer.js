'use strict';

/**
 * Nodemailer Transporter Configuration
 *
 * Creates a single reusable SMTP transporter instance.
 * All email sending goes through this instance — never create
 * a new transporter per email (wasteful, bypasses connection pooling).
 *
 * Gmail setup note:
 *   Use an App Password (not your account password).
 *   Enable 2FA on Gmail → Security → App Passwords → Generate.
 *   This is safer than enabling "less secure app access".
 */

const nodemailer = require('nodemailer');
const config = require('./env');
const logger = require('./logger');

let transporter;

if (process.env.NODE_ENV === 'test') {
  transporter = {
    sendMail: async (options) => {
      logger.info(`[Test Mode] Mock email sent to ${options.to} (subject: ${options.subject})`);
      return {
        messageId: `<mock-${Date.now()}@agrimove.local>`,
        accepted: Array.isArray(options.to) ? options.to : [options.to],
        rejected: [],
        response: '250 Mock email accepted',
      };
    },
    verify: (cb) => {
      if (typeof cb === 'function') {
        cb(null, true);
      }
      return Promise.resolve(true);
    },
    close: () => {},
  };
} else {
  transporter = nodemailer.createTransport({
    host:   config.email.host,
    port:   config.email.port,
    secure: config.email.secure, // true for port 465, false for 587 (STARTTLS)
    auth: {
      user: config.email.user,
      pass: config.email.pass,
    },
    // Connection pool — reuse connections for multiple sends
    pool:           true,
    maxConnections: 5,
    maxMessages:    100,
    // Timeout settings
    connectionTimeout: 10000, // 10 seconds
    greetingTimeout:   5000,
    socketTimeout:     30000,
  });

  // ─── Verify transporter on startup (development only) ─────────────────────────
  // In production this is skipped — startup should not fail if SMTP is temporarily down.
  if (config.server.isDev) {
    transporter.verify((error) => {
      if (error) {
        logger.warn(`Email transporter verification failed: ${error.message}`);
      } else {
        logger.info('Email transporter ready');
      }
    });
  }
}

module.exports = transporter;

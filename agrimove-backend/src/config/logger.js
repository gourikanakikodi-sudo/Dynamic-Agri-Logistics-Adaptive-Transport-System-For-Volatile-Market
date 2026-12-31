'use strict';

/**
 * Winston Logger Configuration
 *
 * Log Levels (low → high severity):
 *   error   → Unhandled exceptions, DB failures, auth breaches
 *   warn    → Deprecated usage, retries, suspicious activity
 *   info    → Normal operational events (server start, DB connected)
 *   http    → HTTP request logs (handled by Morgan)
 *   debug   → Detailed traces during development only
 *
 * Transport Strategy:
 *   Console          → Development only (colored, readable)
 *   error.log        → Persistent error-level logs (production)
 *   combined.log     → All logs at info+ (production)
 *   Daily rotation   → Prevents unbounded log file growth
 */

const winston = require('winston');
const DailyRotateFile = require('winston-daily-rotate-file');
const path = require('path');
const config = require('./env');

// ─── Log directory ─────────────────────────────────────────────────────────────
const LOG_DIR = path.join(process.cwd(), 'logs');

// ─── Custom log format ─────────────────────────────────────────────────────────
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }), // Include stack traces on error objects
  winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` | ${JSON.stringify(meta)}` : '';
    return stack
      ? `[${timestamp}] ${level.toUpperCase()}: ${message}\n${stack}${metaStr}`
      : `[${timestamp}] ${level.toUpperCase()}: ${message}${metaStr}`;
  })
);

// ─── Colorized format for console (dev only) ──────────────────────────────────
const consoleFormat = winston.format.combine(
  winston.format.colorize({ all: true }),
  winston.format.timestamp({ format: 'HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, stack }) => {
    return stack
      ? `[${timestamp}] ${level}: ${message}\n${stack}`
      : `[${timestamp}] ${level}: ${message}`;
  })
);

// ─── Daily rotate transport factory ───────────────────────────────────────────
const createDailyRotateTransport = (filename, level) =>
  new DailyRotateFile({
    filename: path.join(LOG_DIR, `${filename}-%DATE%.log`),
    datePattern: 'YYYY-MM-DD',
    zippedArchive: true,      // Gzip old log files
    maxSize: '10m',           // Rotate at 10MB
    maxFiles: '14d',          // Keep 14 days of logs
    level,
    format: logFormat,
  });

// ─── Transports ───────────────────────────────────────────────────────────────
const transports = [];

if (config.server.isDev || config.server.nodeEnv === 'test') {
  // Development and tests: console output; tests must not write repository log files.
  transports.push(
    new winston.transports.Console({
      level: config.server.nodeEnv === 'test' ? 'info' : 'debug',
      format: consoleFormat,
    })
  );
} else {
  // Production: rotating file transports only
  transports.push(
    createDailyRotateTransport('error', 'error'),
    createDailyRotateTransport('combined', 'info')
  );
}

// ─── Logger instance ──────────────────────────────────────────────────────────
const logger = winston.createLogger({
  level: config.server.isDev ? 'debug' : 'info',
  format: logFormat,
  transports,
  // Prevent Winston from exiting on uncaught exceptions —
  // the process manager handles that
  exitOnError: false,
});

module.exports = logger;

'use strict';

/**
 * Firebase Admin SDK Configuration
 *
 * Initialises firebase-admin lazily from the FIREBASE_SERVICE_ACCOUNT_KEY
 * environment variable, which should contain the complete service-account
 * JSON as a single-line string.
 *
 * Safety contract:
 *   - If the variable is absent or contains invalid JSON the app still starts.
 *   - isFirebaseConfigured() returns false and getFirebaseAdmin() returns null.
 *   - Callers must guard with isFirebaseConfigured() before using the admin SDK.
 *   - Private keys and full service-account JSON are NEVER logged.
 */

const admin  = require('firebase-admin');
const logger = require('./logger');

let _initialized = false;
let _app         = null;

const _init = () => {
  if (_initialized) {return;}
  _initialized = true; // Only attempt once, even if it fails

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;

  if (!raw || raw.trim() === '') {
    logger.info(
      'Firebase: FIREBASE_SERVICE_ACCOUNT_KEY not set — push notifications disabled.'
    );
    return;
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(raw);
  } catch (_parseErr) {
    // Log the problem without revealing the key content
    logger.error(
      'Firebase: FIREBASE_SERVICE_ACCOUNT_KEY contains invalid JSON — push notifications disabled.'
    );
    return;
  }

  if (!serviceAccount.project_id || !serviceAccount.client_email) {
    logger.error(
      'Firebase: service-account JSON is missing required fields (project_id, client_email) — push notifications disabled.'
    );
    return;
  }

  try {
    // Avoid re-initialising when this module is hot-reloaded in tests
    if (admin.apps.length === 0) {
      _app = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
    } else {
      _app = admin.app();
    }
    logger.info(`Firebase: Admin SDK initialised (project: ${serviceAccount.project_id}).`);
  } catch (err) {
    logger.error(`Firebase: Admin SDK initialisation failed — ${err.message}`);
    _app = null;
  }
};

/**
 * Returns the initialised firebase-admin app, or null when not configured.
 * @returns {import('firebase-admin').app.App | null}
 */
const getFirebaseAdmin = () => {
  _init();
  return _app;
};

/**
 * Returns true when the Firebase Admin SDK was successfully initialised.
 * @returns {boolean}
 */
const isFirebaseConfigured = () => {
  _init();
  return _app !== null;
};

module.exports = { getFirebaseAdmin, isFirebaseConfigured };

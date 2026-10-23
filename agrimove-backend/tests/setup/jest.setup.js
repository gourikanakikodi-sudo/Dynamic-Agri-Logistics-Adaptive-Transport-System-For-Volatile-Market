'use strict';

/**
 * Jest Setup File — runs before EACH test file
 *
 * Responsibilities:
 *   1. Ensure .env.test is loaded (belt-and-suspenders — globalSetup also does this)
 *   2. Connect to MongoDB if not already connected
 *   3. Configure global test utilities
 */

const path = require('path');
const dotenv = require('dotenv');

// Load .env.test before any app code is required
dotenv.config({ path: path.join(__dirname, '../../.env.test') });

const mongoose = require('mongoose');

beforeAll(async () => {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGODB_URI);
  }
});

// NOTE: Do NOT close the connection here.
// Each test file should let the connection remain open.
// The globalTeardown.js handles the final close after all suites complete.
// Closing early causes MongoNotConnectedError in later suites.

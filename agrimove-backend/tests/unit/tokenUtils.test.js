'use strict';

/**
 * Unit Tests — JWT Token Utilities
 *
 * Tests token generation, verification, type guards, and expiry handling.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

const jwt = require('jsonwebtoken');

const {
  generateAccessToken,
  generateRefreshToken,
  generateTokenPair,
  verifyToken,
} = require('../../src/utils/generateTokens');

const fakeUser = {
  _id:   '00000000-0000-0000-0000-000000000001',
  id:    '00000000-0000-0000-0000-000000000001',
  role:  'FARMER',
  email: 'farmer@test.com',
};

describe('generateAccessToken', () => {
  it('generates a valid JWT', () => {
    const token = generateAccessToken(fakeUser);
    expect(typeof token).toBe('string');
    expect(token.split('.').length).toBe(3); // header.payload.signature
  });

  it('payload contains sub, role, email, type=access', () => {
    const token = generateAccessToken(fakeUser);
    const decoded = jwt.decode(token);
    expect(decoded.sub).toBe(fakeUser._id.toString());
    expect(decoded.role).toBe('FARMER');
    expect(decoded.email).toBe(fakeUser.email);
    expect(decoded.type).toBe('access');
  });
});

describe('generateRefreshToken', () => {
  it('generates a valid JWT with type=refresh', () => {
    const token = generateRefreshToken(fakeUser);
    const decoded = jwt.decode(token);
    expect(decoded.sub).toBe(fakeUser._id.toString());
    expect(decoded.type).toBe('refresh');
    // Refresh token must NOT contain role or email (minimal payload)
    expect(decoded.role).toBeUndefined();
    expect(decoded.email).toBeUndefined();
  });
});

describe('verifyToken', () => {
  it('verifies a valid access token', () => {
    const token = generateAccessToken(fakeUser);
    const decoded = verifyToken(token, 'access');
    expect(decoded.sub).toBe(fakeUser._id.toString());
    expect(decoded.type).toBe('access');
  });

  it('verifies a valid refresh token', () => {
    const token = generateRefreshToken(fakeUser);
    const decoded = verifyToken(token, 'refresh');
    expect(decoded.sub).toBe(fakeUser._id.toString());
  });

  it('throws JsonWebTokenError for access token used as refresh', () => {
    const accessToken = generateAccessToken(fakeUser);
    expect(() => verifyToken(accessToken, 'refresh')).toThrow();
  });

  it('throws JsonWebTokenError for refresh token used as access', () => {
    const refreshToken = generateRefreshToken(fakeUser);
    expect(() => verifyToken(refreshToken, 'access')).toThrow();
  });

  it('throws JsonWebTokenError for malformed token', () => {
    expect(() => verifyToken('not.a.real.token', 'access')).toThrow();
  });

  it('throws TokenExpiredError for expired token', () => {
    const config = require('../../src/config/env');
    const expiredToken = jwt.sign(
      { sub: fakeUser._id.toString(), role: 'FARMER', email: fakeUser.email, type: 'access' },
      config.jwt.accessSecret,
      { expiresIn: '0s', issuer: 'agrimove-api', audience: 'agrimove-client' }
    );
    try {
      verifyToken(expiredToken, 'access');
      fail('Should have thrown');
    } catch (e) {
      expect(e.name).toBe('TokenExpiredError');
    }
  });

  it('throws for token signed with wrong secret', () => {
    const wrongToken = jwt.sign(
      { sub: fakeUser._id.toString(), type: 'access' },
      'wrong_secret_that_is_long_enough_to_pass_config_validation',
      { issuer: 'agrimove-api', audience: 'agrimove-client' }
    );
    expect(() => verifyToken(wrongToken, 'access')).toThrow();
  });
});

describe('generateTokenPair', () => {
  it('returns both access and refresh tokens', () => {
    const pair = generateTokenPair(fakeUser);
    expect(pair.accessToken).toBeDefined();
    expect(pair.refreshToken).toBeDefined();
    expect(pair.accessToken).not.toBe(pair.refreshToken);
  });
});

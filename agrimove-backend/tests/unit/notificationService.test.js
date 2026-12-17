'use strict';

/**
 * Unit Tests — Push Notification Service (FCM branch tree)
 *
 * The service's branches are driven by two collaborators, mocked here:
 *   - src/config/firebase        → isFirebaseConfigured / getFirebaseAdmin
 *   - user.repository           → getFcmTokens / removeStaleFcmTokens
 *
 * Covered behaviour (all real service code paths, no DB):
 *   - Firebase unconfigured → noop result, no token load, no send
 *   - Token load failure    → noop result, send never called
 *   - Registered but tokenless user → noop result
 *   - Successful multicast with a stale token → stale-token removal invoked
 *     for exactly the failed unmapped-code tokens; success/failure counts
 *     propagated; data payload values coerced to strings ('' for null/undef)
 *   - Multicast rejection  → noop result, no stale-token cleanup
 *   - Failure with an unmapped error code → NO stale-token removal
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env.test') });

jest.mock('../../src/config/firebase', () => ({
  isFirebaseConfigured: jest.fn(),
  getFirebaseAdmin: jest.fn(),
}));

jest.mock('../../src/db/repositories/user.repository', () => ({
  getFcmTokens: jest.fn(),
  removeStaleFcmTokens: jest.fn(),
}));

const firebaseConfig = require('../../src/config/firebase');
const UserRepo        = require('../../src/db/repositories/user.repository');
const {
  sendPushNotification,
} = require('../../src/modules/notifications/notification.service');

const USER_ID = '00000000-0000-0000-0000-00000000face';

const buildMessaging = (sendImpl) => {
  const send = jest.fn(sendImpl);
  const messaging = jest.fn(() => ({ sendEachForMulticast: send }));
  firebaseConfig.getFirebaseAdmin.mockReturnValue({ messaging });
  return { send, messaging };
};

beforeEach(() => {
  jest.clearAllMocks();

  UserRepo.getFcmTokens.mockReset();
  UserRepo.removeStaleFcmTokens.mockReset();
  UserRepo.removeStaleFcmTokens.mockResolvedValue(undefined);
});

describe('sendPushNotification — unconfigured / failure guards', () => {
  it('returns the noop result before touching tokens when Firebase is unconfigured', async () => {
    firebaseConfig.isFirebaseConfigured.mockReturnValue(false);

    const result = await sendPushNotification(USER_ID, {
      title: 'T', body: 'B', data: { k: 'v' },
    });

    expect(result).toEqual({ sent: false, successCount: 0, failureCount: 0 });
    expect(UserRepo.getFcmTokens).not.toHaveBeenCalled();
    expect(firebaseConfig.getFirebaseAdmin).not.toHaveBeenCalled();
  });

  it('returns the noop result when token loading rejects', async () => {
    firebaseConfig.isFirebaseConfigured.mockReturnValue(true);
    UserRepo.getFcmTokens.mockRejectedValue(new Error('db down'));

    const result = await sendPushNotification(USER_ID, { title: 'T', body: 'B' });

    expect(result).toEqual({ sent: false, successCount: 0, failureCount: 0 });
    expect(firebaseConfig.getFirebaseAdmin).not.toHaveBeenCalled();
  });

  it('returns the noop result when the user has no registered tokens', async () => {
    firebaseConfig.isFirebaseConfigured.mockReturnValue(true);
    UserRepo.getFcmTokens.mockResolvedValue([]);

    const result = await sendPushNotification(USER_ID, { title: 'T', body: 'B' });

    expect(result).toEqual({ sent: false, successCount: 0, failureCount: 0 });
    expect(firebaseConfig.getFirebaseAdmin).not.toHaveBeenCalled();
  });

  it('returns the noop result when the multicast send rejects', async () => {
    firebaseConfig.isFirebaseConfigured.mockReturnValue(true);
    UserRepo.getFcmTokens.mockResolvedValue([
      { token: 'token-a' }, { token: 'token-b' },
    ]);
    const { send } = buildMessaging(jest.fn().mockRejectedValue(new Error('fcm 500')));

    const result = await sendPushNotification(USER_ID, { title: 'T', body: 'B' });

    expect(result).toEqual({ sent: false, successCount: 0, failureCount: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(UserRepo.removeStaleFcmTokens).not.toHaveBeenCalled();
  });
});

describe('sendPushNotification — configured send paths', () => {
  it('sends to every token, coerces data values, and reports counts', async () => {
    firebaseConfig.isFirebaseConfigured.mockReturnValue(true);
    UserRepo.getFcmTokens.mockResolvedValue([
      { token: 'token-a' }, { token: 'token-b' },
    ]);
    const { send, messaging } = buildMessaging(jest.fn().mockResolvedValue({
      successCount: 2,
      failureCount: 0,
      responses: [
        { success: true },
        { success: true },
      ],
    }));

    const result = await sendPushNotification(USER_ID, {
      title: 'Invoice Issued',
      body:  '₹1365 issued',
      data:  { invoiceId: 42, note: null },
    });

    expect(result).toEqual({ sent: true, successCount: 2, failureCount: 0 });
    expect(messaging).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);

    const payload = send.mock.calls[0][0];
    expect(payload.tokens).toEqual(['token-a', 'token-b']);
    expect(payload.notification).toEqual({ title: 'Invoice Issued', body: '₹1365 issued' });
    // FCM requires string data; null becomes the empty string.
    expect(payload.data).toEqual({ invoiceId: '42', note: '' });
    expect(UserRepo.removeStaleFcmTokens).not.toHaveBeenCalled();
  });

  it('removes exactly the tokens whose failure maps to a stale-token code', async () => {
    firebaseConfig.isFirebaseConfigured.mockReturnValue(true);
    UserRepo.getFcmTokens.mockResolvedValue([
      { token: 'token-ok' },
      { token: 'token-stale' },
      { token: 'token-unknown-fail' },
    ]);
    const { send } = buildMessaging(jest.fn().mockResolvedValue({
      successCount: 1,
      failureCount: 2,
      responses: [
        { success: true },
        { success: false, error: { code: 'messaging/registration-token-not-registered' } },
        { success: false, error: { code: 'messaging/some-other-code' } },
      ],
    }));

    const result = await sendPushNotification(USER_ID, { title: 'T', body: 'B' });

    expect(result).toEqual({ sent: true, successCount: 1, failureCount: 2 });
    expect(UserRepo.removeStaleFcmTokens).toHaveBeenCalledTimes(1);
    expect(UserRepo.removeStaleFcmTokens).toHaveBeenCalledWith(
      USER_ID,
      ['token-stale']
    );
  });

  it('does not remove tokens when failures carry unmapped error codes', async () => {
    firebaseConfig.isFirebaseConfigured.mockReturnValue(true);
    UserRepo.getFcmTokens.mockResolvedValue([{ token: 'token-x' }]);
    buildMessaging(jest.fn().mockResolvedValue({
      successCount: 0,
      failureCount: 1,
      responses: [
        { success: false, error: { code: 'messaging/quota-exceeded' } },
      ],
    }));

    const result = await sendPushNotification(USER_ID, { title: 'T', body: 'B' });

    expect(result).toEqual({ sent: false, successCount: 0, failureCount: 1 });
    expect(UserRepo.removeStaleFcmTokens).not.toHaveBeenCalled();
  });
});

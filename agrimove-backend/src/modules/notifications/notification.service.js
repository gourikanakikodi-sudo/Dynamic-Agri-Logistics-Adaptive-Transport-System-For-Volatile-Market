'use strict';

/**
 * Push Notification Service — PostgreSQL implementation (Step 5C)
 *
 * FCM token reads and stale-token cleanup now use UserRepository
 * instead of the Mongoose User model.
 * All safety contracts and behavior are preserved.
 */

const UserRepo = require('../../db/repositories/user.repository');
const logger   = require('../../config/logger');
const { isFirebaseConfigured, getFirebaseAdmin } = require('../../config/firebase');

const sendPushNotification = async (userId, { title, body, data = {} }) => {
  const noop = { sent: false, successCount: 0, failureCount: 0 };

  if (!isFirebaseConfigured()) {
    logger.debug(`FCM: not configured — skipping notification for user ${userId}.`);
    return noop;
  }

  // ── Load FCM tokens from PostgreSQL ────────────────────────────────────────
  let fcmTokens;
  try {
    fcmTokens = await UserRepo.getFcmTokens(userId);
  } catch (err) {
    logger.error(`FCM: failed to load tokens for user ${userId} — ${err.message}`);
    return noop;
  }

  if (!fcmTokens || fcmTokens.length === 0) {
    logger.debug(`FCM: no tokens registered for user ${userId} — skipping.`);
    return noop;
  }

  const tokens = fcmTokens.map((t) => t.token);

  // Coerce data values to strings (FCM requirement)
  const safeData = {};
  for (const [k, v] of Object.entries(data)) {
    safeData[k] = (v === null || v === undefined) ? '' : String(v);
  }

  const adminApp  = getFirebaseAdmin();
  const messaging = adminApp.messaging();

  let response;
  try {
    response = await messaging.sendEachForMulticast({
      tokens,
      notification: { title, body },
      data:         safeData,
      android: {
        priority: 'high',
        notification: { title, body, sound: 'default' },
      },
      apns: {
        payload: {
          aps: { alert: { title, body }, sound: 'default', badge: 1 },
        },
      },
    });
  } catch (err) {
    logger.error(`FCM: multicast send failed for user ${userId} — ${err.message}`);
    return noop;
  }

  // ── Remove invalid / unregistered tokens ──────────────────────────────────
  const tokensToRemove = [];
  response.responses.forEach((r, i) => {
    if (!r.success) {
      const code = r.error?.code;
      if (
        code === 'messaging/invalid-registration-token' ||
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-argument'
      ) {
        tokensToRemove.push(tokens[i]);
      }
    }
  });

  if (tokensToRemove.length > 0) {
    UserRepo.removeStaleFcmTokens(userId, tokensToRemove).catch((err) =>
      logger.error(`FCM: failed to remove stale tokens for user ${userId} — ${err.message}`)
    );
    logger.info(`FCM: removed ${tokensToRemove.length} stale token(s) for user ${userId}.`);
  }

  const { successCount, failureCount } = response;
  if (failureCount > 0) {
    logger.warn(`FCM: ${failureCount} of ${tokens.length} sends failed for user ${userId}.`);
  }
  logger.debug(`FCM: user ${userId} — sent ${successCount}/${tokens.length}.`);

  return { sent: successCount > 0, successCount, failureCount };
};

module.exports = { sendPushNotification };

'use strict';

const { pgPool } = require('../../config/postgres');

const findEligibleUserByPhone = async (phone) => {
  const { rows } = await pgPool.query(
    `SELECT u.id, u.full_name AS "fullName", u.phone
     FROM users u
     WHERE u.phone = $1 AND u.role = 'DRIVER' AND u.status = 'ACTIVE'
       AND u.is_email_verified = TRUE AND u.is_deleted = FALSE
       AND NOT EXISTS (SELECT 1 FROM drivers d WHERE d.user_id = u.id)
       AND NOT EXISTS (
         SELECT 1 FROM driver_provider_invitations i
         WHERE i.driver_user_id = u.id AND i.status = 'PENDING'
           AND i.expires_at > NOW()
       )
     LIMIT 1`,
    [phone]
  );
  return rows[0] || null;
};

const create = async ({
  userId,
  providerId,
  invitedByUserId,
  employeeId,
  licenseNumber,
  licenseType,
  licenseExpiry,
}) => {
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE driver_provider_invitations
       SET status = 'EXPIRED', responded_at = NOW()
       WHERE driver_user_id = $1 AND status = 'PENDING' AND expires_at <= NOW()`,
      [userId]
    );
    const eligible = await client.query(
      `SELECT id FROM users u
       WHERE id = $1 AND role = 'DRIVER' AND status = 'ACTIVE'
         AND is_email_verified = TRUE AND is_deleted = FALSE
         AND NOT EXISTS (SELECT 1 FROM drivers d WHERE d.user_id = u.id)
         AND NOT EXISTS (
           SELECT 1 FROM driver_provider_invitations i
           WHERE i.driver_user_id = u.id AND i.status = 'PENDING'
             AND i.expires_at > NOW()
         )
       FOR UPDATE`,
      [userId]
    );
    if (!eligible.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }

    const { rows } = await client.query(
      `INSERT INTO driver_provider_invitations (
         driver_user_id, provider_id, invited_by_user_id, employee_id,
         license_number, license_type, license_expiry
       ) VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id, driver_user_id, provider_id, employee_id,
         license_number, license_type, license_expiry, status,
         expires_at, created_at`,
      [userId, providerId, invitedByUserId, employeeId || null,
        licenseNumber, licenseType, licenseExpiry]
    );
    await client.query('COMMIT');
    return rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') return null;
    throw error;
  } finally {
    client.release();
  }
};

const listPendingForDriver = async (driverUserId) => {
  await pgPool.query(
    `UPDATE driver_provider_invitations SET status = 'EXPIRED', responded_at = NOW()
     WHERE driver_user_id = $1 AND status = 'PENDING' AND expires_at <= NOW()`,
    [driverUserId]
  );
  const { rows } = await pgPool.query(
    `SELECT i.id, i.provider_id AS "providerId", lp.company_name AS "companyName",
       i.employee_id AS "employeeId", i.license_number AS "licenseNumber",
       i.license_type AS "licenseType", i.license_expiry AS "licenseExpiry",
       i.expires_at AS "expiresAt", i.created_at AS "createdAt"
     FROM driver_provider_invitations i
     JOIN logistics_providers lp ON lp.id = i.provider_id
     WHERE i.driver_user_id = $1 AND i.status = 'PENDING'
       AND i.expires_at > NOW() AND lp.is_active = TRUE AND lp.is_deleted = FALSE
       AND lp.verification_status = 'VERIFIED'
     ORDER BY i.created_at DESC`,
    [driverUserId]
  );
  return rows;
};

const respond = async ({ invitationId, driverUserId, accept }) => {
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');
    const invitationResult = await client.query(
      `SELECT * FROM driver_provider_invitations
       WHERE id = $1 AND driver_user_id = $2 FOR UPDATE`,
      [invitationId, driverUserId]
    );
    const invitation = invitationResult.rows[0];
    if (!invitation) {
      await client.query('ROLLBACK');
      return { outcome: 'NOT_FOUND' };
    }
    if (invitation.status !== 'PENDING') {
      await client.query('ROLLBACK');
      return { outcome: 'NOT_PENDING' };
    }
    if (new Date(invitation.expires_at) <= new Date()) {
      await client.query(
        `UPDATE driver_provider_invitations
         SET status = 'EXPIRED', responded_at = NOW()
         WHERE id = $1`,
        [invitationId]
      );
      await client.query('COMMIT');
      return { outcome: 'EXPIRED' };
    }
    if (!accept) {
      await client.query(
        `UPDATE driver_provider_invitations
         SET status = 'DECLINED', responded_at = NOW()
         WHERE id = $1`,
        [invitationId]
      );
      await client.query('COMMIT');
      return { outcome: 'DECLINED' };
    }

    const userResult = await client.query(
      `SELECT id FROM users
       WHERE id = $1 AND role = 'DRIVER' AND status = 'ACTIVE'
         AND is_email_verified = TRUE AND is_deleted = FALSE
       FOR UPDATE`,
      [driverUserId]
    );
    const providerResult = await client.query(
      `SELECT id FROM logistics_providers
       WHERE id = $1 AND verification_status = 'VERIFIED'
         AND is_active = TRUE AND is_deleted = FALSE
       FOR UPDATE`,
      [invitation.provider_id]
    );
    if (!userResult.rowCount || !providerResult.rowCount) {
      await client.query('ROLLBACK');
      return { outcome: 'INELIGIBLE' };
    }

    try {
      const driverResult = await client.query(
        `INSERT INTO drivers (
           user_id, provider_id, employee_id, license_number,
           license_type, license_expiry
         ) VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING id`,
        [driverUserId, invitation.provider_id, invitation.employee_id,
          invitation.license_number, invitation.license_type,
          invitation.license_expiry]
      );
      await client.query(
        `UPDATE driver_provider_invitations
         SET status = 'ACCEPTED', responded_at = NOW()
         WHERE id = $1`,
        [invitationId]
      );
      await client.query('COMMIT');
      return { outcome: 'ACCEPTED', driverId: driverResult.rows[0].id };
    } catch (error) {
      if (error.code === '23505') {
        await client.query('ROLLBACK');
        return { outcome: 'ALREADY_ASSOCIATED' };
      }
      throw error;
    }
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

module.exports = { findEligibleUserByPhone, create, listPendingForDriver, respond };

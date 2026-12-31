'use strict';

/**
 * Email Utility
 *
 * Centralises all email sending logic.
 * Every email type has its own named function — no magic strings in services.
 *
 * Pattern:
 *   Services call: sendVerificationEmail(email, name, otp)
 *   NOT:           sendEmail({ to, subject, html })
 *
 * Why named functions vs generic sendEmail()?
 *   Named functions enforce that every email has a template.
 *   A generic function encourages inline HTML strings scattered across services.
 *   Named functions are also easier to mock in tests.
 *
 * Template design:
 *   Inline CSS only — email clients strip <style> tags.
 *   Dark green (#16a34a) primary colour — matches AgriMove design system.
 *   Plain, readable, mobile-friendly layout.
 */

const transporter = require('../config/nodemailer');
const config = require('../config/env');
const logger = require('../config/logger');

// ─── Base template wrapper ─────────────────────────────────────────────────────

const baseTemplate = (content) => `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AgriMove</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:Inter,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f4f6;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">

          <!-- Header -->
          <tr>
            <td style="background-color:#16a34a;padding:28px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">
                🌿 AgriMove
              </h1>
              <p style="margin:4px 0 0;color:#bbf7d0;font-size:13px;">
                Smart Agricultural Transport & Supply Chain
              </p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:40px;">
              ${content}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f9fafb;padding:24px 40px;text-align:center;border-top:1px solid #e5e7eb;">
              <p style="margin:0;color:#9ca3af;font-size:12px;line-height:1.6;">
                This is an automated email from AgriMove. Please do not reply to this email.<br/>
                © ${new Date().getFullYear()} AgriMove. All rights reserved.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

// ─── OTP block component ───────────────────────────────────────────────────────

const otpBlock = (otp) => `
  <div style="text-align:center;margin:32px 0;">
    <div style="display:inline-block;background-color:#f0fdf4;border:2px dashed #16a34a;border-radius:12px;padding:20px 40px;">
      <p style="margin:0 0 4px;color:#6b7280;font-size:13px;text-transform:uppercase;letter-spacing:1px;">Your OTP</p>
      <p style="margin:0;color:#14532d;font-size:40px;font-weight:700;letter-spacing:12px;font-family:monospace;">${otp}</p>
      <p style="margin:8px 0 0;color:#6b7280;font-size:12px;">Valid for 10 minutes</p>
    </div>
  </div>
`;

// ─── Core send function ────────────────────────────────────────────────────────

/**
 * Core email sender — not exported directly.
 * All public functions call this internally.
 */
const _send = async ({ to, subject, html }) => {
  try {
    const info = await transporter.sendMail({
      from:    config.email.from,
      to,
      subject,
      html,
    });
    if (info.rejected?.length || !info.accepted?.length) {
      const details = info.rejected?.length
        ? `SMTP rejected ${info.rejected.length} recipient(s)`
        : 'SMTP did not accept the recipient';
      logger.error(`${details} | Subject: ${subject}`);
      return { success: false, error: details };
    }
    logger.info(`Email sent to ${to} | MessageId: ${info.messageId} | Subject: ${subject}`);
    return { success: true, messageId: info.messageId };
  } catch (err) {
    // Email failure should NEVER crash the request.
    // Log the error and return failure — callers decide what to do.
    logger.error(`Email send failed to ${to}: ${err.message}`);
    return { success: false, error: err.message };
  }
};

// ─── Public email functions ────────────────────────────────────────────────────

/**
 * Sends OTP for email verification during registration.
 */
const sendVerificationEmail = async (to, fullName, otp) => {
  const html = baseTemplate(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:22px;font-weight:600;">Verify Your Email</h2>
    <p style="margin:0 0 24px;color:#6b7280;font-size:15px;line-height:1.6;">
      Hi ${fullName}, welcome to AgriMove! Please use the OTP below to verify your email address and activate your account.
    </p>
    ${otpBlock(otp)}
    <p style="margin:0;color:#9ca3af;font-size:13px;line-height:1.6;">
      If you did not create an AgriMove account, you can safely ignore this email.
    </p>
  `);

  return _send({
    to,
    subject: 'Verify your AgriMove account',
    html,
  });
};

/**
 * Sends OTP for password reset.
 */
const sendPasswordResetEmail = async (to, fullName, otp) => {
  const html = baseTemplate(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:22px;font-weight:600;">Reset Your Password</h2>
    <p style="margin:0 0 24px;color:#6b7280;font-size:15px;line-height:1.6;">
      Hi ${fullName}, we received a request to reset your AgriMove password.
      Use the OTP below to proceed. This OTP will expire in 10 minutes.
    </p>
    ${otpBlock(otp)}
    <div style="background-color:#fef2f2;border-left:4px solid #ef4444;border-radius:4px;padding:12px 16px;margin-top:24px;">
      <p style="margin:0;color:#dc2626;font-size:13px;font-weight:500;">
        ⚠ If you did not request a password reset, your account may be at risk.
        Please contact support immediately.
      </p>
    </div>
  `);

  return _send({
    to,
    subject: 'Reset your AgriMove password',
    html,
  });
};

/**
 * Sends a welcome email after successful email verification.
 */
const sendWelcomeEmail = async (to, fullName, role) => {
  const roleLabel = {
    FARMER:             'Farmer',
    AGENT:              'Agent / Aggregator',
    LOGISTICS_PROVIDER: 'Logistics Provider',
    DRIVER:             'Driver',
  }[role] || role;

  const html = baseTemplate(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:22px;font-weight:600;">
      Welcome to AgriMove, ${fullName}! 🎉
    </h2>
    <p style="margin:0 0 24px;color:#6b7280;font-size:15px;line-height:1.6;">
      Your account has been verified and you are now registered as a <strong>${roleLabel}</strong>
      on the AgriMove platform.
    </p>
    <div style="background-color:#f0fdf4;border-radius:8px;padding:20px;margin-bottom:24px;">
      <p style="margin:0 0 8px;color:#14532d;font-size:14px;font-weight:600;">What you can do now:</p>
      <ul style="margin:0;padding-left:20px;color:#374151;font-size:14px;line-height:1.8;">
        <li>Log in to your dashboard</li>
        <li>Complete your profile</li>
        <li>Start using the platform</li>
      </ul>
    </div>
    <p style="margin:0;color:#9ca3af;font-size:13px;">
      If you have any questions, reply to this email or contact our support team.
    </p>
  `);

  return _send({
    to,
    subject: 'Welcome to AgriMove — Your account is ready',
    html,
  });
};

/**
 * Sends a notification email for shipment status change.
 * Used by NotificationService for critical status events.
 */
const sendShipmentStatusEmail = async (to, fullName, shipmentId, status, message) => {
  const html = baseTemplate(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:22px;font-weight:600;">Shipment Update</h2>
    <p style="margin:0 0 24px;color:#6b7280;font-size:15px;line-height:1.6;">
      Hi ${fullName}, here is an update on your shipment.
    </p>
    <div style="background-color:#f9fafb;border-radius:8px;padding:20px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="color:#6b7280;font-size:13px;padding-bottom:8px;">Shipment ID</td>
          <td style="color:#111827;font-size:13px;font-weight:600;text-align:right;padding-bottom:8px;font-family:monospace;">${shipmentId}</td>
        </tr>
        <tr>
          <td style="color:#6b7280;font-size:13px;">Status</td>
          <td style="color:#16a34a;font-size:13px;font-weight:600;text-align:right;">${status.replace(/_/g, ' ')}</td>
        </tr>
      </table>
    </div>
    <p style="margin:0;color:#374151;font-size:14px;line-height:1.6;">${message}</p>
  `);

  return _send({
    to,
    subject: `Shipment ${shipmentId} — ${status.replace(/_/g, ' ')}`,
    html,
  });
};

/**
 * Sends invoice generated notification email.
 */
const sendInvoiceEmail = async (to, fullName, shipmentId, amount) => {
  const html = baseTemplate(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:22px;font-weight:600;">Invoice Generated</h2>
    <p style="margin:0 0 24px;color:#6b7280;font-size:15px;line-height:1.6;">
      Hi ${fullName}, your invoice has been generated for shipment <strong>${shipmentId}</strong>.
    </p>
    <div style="background-color:#f0fdf4;border-radius:8px;padding:24px;text-align:center;margin-bottom:24px;">
      <p style="margin:0 0 4px;color:#6b7280;font-size:13px;">Total Amount</p>
      <p style="margin:0;color:#14532d;font-size:36px;font-weight:700;">₹${amount.toLocaleString('en-IN')}</p>
    </div>
    <p style="margin:0;color:#6b7280;font-size:13px;line-height:1.6;">
      Log in to your AgriMove dashboard to view and download the full invoice.
    </p>
  `);

  return _send({
    to,
    subject: `Invoice for Shipment ${shipmentId} — AgriMove`,
    html,
  });
};

/**
 * Sends a system-wide announcement email (admin broadcast).
 */
const sendAnnouncementEmail = async (to, fullName, title, body) => {
  const html = baseTemplate(`
    <div style="display:inline-block;background-color:#eff6ff;color:#1d4ed8;font-size:11px;font-weight:600;
                text-transform:uppercase;letter-spacing:1px;padding:4px 10px;border-radius:4px;margin-bottom:16px;">
      Platform Announcement
    </div>
    <h2 style="margin:0 0 16px;color:#111827;font-size:22px;font-weight:600;">${title}</h2>
    <p style="margin:0 0 24px;color:#374151;font-size:15px;line-height:1.7;">Hi ${fullName},</p>
    <div style="color:#374151;font-size:15px;line-height:1.7;">${body}</div>
  `);

  return _send({
    to,
    subject: `AgriMove Announcement: ${title}`,
    html,
  });
};

module.exports = {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendShipmentStatusEmail,
  sendInvoiceEmail,
  sendAnnouncementEmail,
};

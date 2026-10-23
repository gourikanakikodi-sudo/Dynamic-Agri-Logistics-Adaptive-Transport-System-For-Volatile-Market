'use strict';

/**
 * Cloudinary Configuration
 *
 * Cloudinary is used for all file storage in AgriMove:
 *   - User avatars
 *   - Driver license scans
 *   - Vehicle photos and documents
 *   - Logistics provider business documents
 *   - Proof-of-delivery (POD) uploads
 *
 * Why Cloudinary over local disk storage?
 *   - Local storage doesn't survive server restarts/redeployments
 *   - Cloudinary provides automatic image optimization, resizing, and CDN delivery
 *   - Free tier is sufficient for an academic project (25GB storage, 25GB bandwidth/month)
 *   - Deletion is managed via publicId — no orphan files
 *
 * Folder structure on Cloudinary:
 *   agrimove/
 *     avatars/          ← User profile pictures
 *     documents/        ← Business and compliance documents
 *       licenses/       ← Driver license scans
 *       vehicles/       ← Vehicle insurance, fitness certificates
 *       providers/      ← Logistics provider registration docs
 *     photos/
 *       vehicles/       ← Vehicle photos
 *     pod/              ← Proof of delivery uploads
 */

const cloudinary = require('cloudinary').v2;
const config = require('./env');
const logger = require('./logger');

cloudinary.config({
  cloud_name: config.cloudinary.cloudName,
  api_key:    config.cloudinary.apiKey,
  api_secret: config.cloudinary.apiSecret,
  secure:     true, // Always use HTTPS URLs
});

// Log Cloudinary config status on startup (without exposing secrets)
if (config.cloudinary.cloudName) {
  logger.info(`Cloudinary configured: cloud_name=${config.cloudinary.cloudName}`);
} else {
  logger.warn('Cloudinary not configured — file uploads will fail');
}

module.exports = cloudinary;

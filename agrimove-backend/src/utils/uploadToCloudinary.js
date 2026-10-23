'use strict';

/**
 * Cloudinary Upload Utility
 *
 * Abstracts all Cloudinary upload and delete operations.
 * Services call these functions — they never import cloudinary directly.
 *
 * Upload pipeline:
 *   1. Multer receives file → stores in memory (buffer)
 *   2. Buffer is converted to a base64 data URI
 *   3. Data URI is uploaded to Cloudinary
 *   4. Cloudinary returns { url, public_id }
 *   5. url + publicId are stored in the database
 *
 * Why memory storage (not disk)?
 *   Disk storage requires a temp directory that must be cleaned up.
 *   Memory storage is simpler for files under 5MB and avoids temp file leaks.
 *   The 5MB limit (enforced by Multer) keeps memory usage bounded.
 */

const cloudinary = require('../config/cloudinary');
const ApiError = require('./ApiError');
const { HTTP_STATUS } = require('../constants/httpStatus.constants');

// ─── Upload Folders ────────────────────────────────────────────────────────────
const UPLOAD_FOLDERS = Object.freeze({
  AVATAR:            'agrimove/avatars',
  DRIVER_LICENSE:    'agrimove/documents/licenses',
  VEHICLE_PHOTO:     'agrimove/photos/vehicles',
  VEHICLE_DOC:       'agrimove/documents/vehicles',
  PROVIDER_DOC:      'agrimove/documents/providers',
  POD:               'agrimove/pod',
});

/**
 * Uploads a file buffer to Cloudinary.
 *
 * @param {Buffer}  buffer      - File buffer from Multer memory storage
 * @param {string}  folder      - Cloudinary folder path (use UPLOAD_FOLDERS constants)
 * @param {object}  [options]   - Additional Cloudinary upload options
 * @returns {Promise<{ url: string, publicId: string }>}
 */
const uploadToCloudinary = (buffer, folder, options = {}) => {
  return new Promise((resolve, reject) => {
    const uploadOptions = {
      folder,
      resource_type: 'auto',       // Handles images and PDFs
      quality:       'auto:good',  // Automatic quality optimisation for images
      fetch_format:  'auto',       // Serve WebP where supported
      ...options,
    };

    // Upload from buffer using upload_stream (no temp file needed)
    const uploadStream = cloudinary.uploader.upload_stream(
      uploadOptions,
      (error, result) => {
        if (error) {
          return reject(
            new ApiError(
              HTTP_STATUS.INTERNAL_SERVER_ERROR,
              `File upload failed: ${error.message}`
            )
          );
        }
        resolve({
          url:      result.secure_url,
          publicId: result.public_id,
        });
      }
    );

    uploadStream.end(buffer);
  });
};

/**
 * Deletes a file from Cloudinary by its public_id.
 * Called when a user replaces their avatar or a document is superseded.
 * Failure is logged but not thrown — a delete failure should not break
 * the user's upload flow.
 *
 * @param {string} publicId - Cloudinary public_id to delete
 * @param {string} [resourceType='image']
 * @returns {Promise<boolean>} true if deleted, false if failed
 */
const deleteFromCloudinary = async (publicId, resourceType = 'image') => {
  if (!publicId) {
    return false;
  }

  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
    });
    return result.result === 'ok';
  } catch (err) {
    // Import logger lazily to avoid circular dependency
    const logger = require('../config/logger');
    logger.error(`Cloudinary delete failed for publicId ${publicId}: ${err.message}`);
    return false;
  }
};

module.exports = { uploadToCloudinary, deleteFromCloudinary, UPLOAD_FOLDERS };

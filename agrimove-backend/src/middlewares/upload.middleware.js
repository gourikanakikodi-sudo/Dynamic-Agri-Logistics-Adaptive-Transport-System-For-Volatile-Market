'use strict';

/**
 * Multer Upload Middleware Factory
 *
 * Multer handles multipart/form-data parsing (file uploads).
 * This module exports pre-configured middleware instances for each upload type.
 *
 * Storage strategy: memoryStorage
 *   Files are held in RAM as Buffer objects.
 *   Immediately piped to Cloudinary via upload_stream.
 *   No temp files written to disk — cleaner, no cleanup required.
 *   Safe for files up to 5MB (enforced here).
 *
 * Security controls applied here:
 *   1. File size limit: 5MB max
 *   2. File count limit: varies by upload type
 *   3. MIME type whitelist: only allowed types pass
 *   4. Field name validation: unexpected fields are rejected
 *
 * Usage in routes:
 *   router.post('/avatar', uploadAvatar, asyncHandler(controller.uploadAvatar));
 *   router.post('/documents', uploadDocuments, asyncHandler(controller.uploadDocs));
 */

const multer = require('multer');
const ApiError = require('../utils/ApiError');
const { HTTP_STATUS } = require('../constants/httpStatus.constants');

// ─── Memory storage (no disk writes) ─────────────────────────────────────────
const storage = multer.memoryStorage();

// ─── MIME type whitelists ──────────────────────────────────────────────────────
const IMAGE_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const DOCUMENT_MIME_TYPES = [...IMAGE_MIME_TYPES, 'application/pdf'];

// ─── File filter factory ──────────────────────────────────────────────────────

/**
 * Creates a Multer fileFilter function for a given MIME type whitelist.
 * @param {string[]} allowedTypes
 * @returns {Function} Multer fileFilter
 */
const createFileFilter = (allowedTypes) => (_req, file, cb) => {
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true); // Accept the file
  } else {
    cb(
      new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Invalid file type. Allowed: ${allowedTypes
          .map((t) => t.split('/')[1].toUpperCase())
          .join(', ')}`
      ),
      false // Reject the file
    );
  }
};

// ─── Base Multer instance ─────────────────────────────────────────────────────
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

// ─── Pre-configured upload middleware ─────────────────────────────────────────

/**
 * Single image upload for user avatars.
 * Field name: "avatar"
 * Allowed: JPEG, PNG, WebP
 * Max size: 5MB
 */
const uploadAvatar = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: createFileFilter(IMAGE_MIME_TYPES),
}).single('avatar');

/**
 * Single document upload (image or PDF).
 * Field name: "document"
 * Allowed: JPEG, PNG, WebP, PDF
 * Max size: 5MB
 */
const uploadDocument = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: createFileFilter(DOCUMENT_MIME_TYPES),
}).single('document');

/**
 * Multiple document uploads (e.g. vehicle photos — up to 4).
 * Field name: "photos"
 */
const uploadVehiclePhotos = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 4 },
  fileFilter: createFileFilter(IMAGE_MIME_TYPES),
}).array('photos', 4);

/**
 * Proof of Delivery upload — image or PDF.
 * Field name: "pod"
 */
const uploadPOD = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: createFileFilter(DOCUMENT_MIME_TYPES),
}).single('pod');

/**
 * Mixed fields upload — company logo + documents.
 * Used by Logistics Provider profile setup.
 */
const uploadProviderDocs = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 5 },
  fileFilter: createFileFilter(DOCUMENT_MIME_TYPES),
}).fields([
  { name: 'logo',      maxCount: 1 },
  { name: 'documents', maxCount: 4 },
]);

// ─── Multer error wrapper ──────────────────────────────────────────────────────
/**
 * Wraps a Multer middleware to properly forward MulterErrors to Express
 * error handler. Without this, Multer errors bypass the global error handler.
 *
 * Usage:
 *   router.post('/avatar', handleUpload(uploadAvatar), controller.uploadAvatar);
 */
const handleUpload = (uploadMiddleware) => (req, res, next) => {
  uploadMiddleware(req, res, (err) => {
    if (!err) {
      return next();
    }
    // Multer-specific errors get a clean message
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new ApiError(HTTP_STATUS.BAD_REQUEST, 'File too large. Maximum size is 5MB.'));
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return next(new ApiError(HTTP_STATUS.BAD_REQUEST, 'Too many files or unexpected file field.'));
    }
    // ApiError thrown by fileFilter — forward directly
    if (err instanceof ApiError) {
      return next(err);
    }
    next(err);
  });
};

module.exports = {
  uploadAvatar,
  uploadDocument,
  uploadVehiclePhotos,
  uploadPOD,
  uploadProviderDocs,
  handleUpload,
  IMAGE_MIME_TYPES,
  DOCUMENT_MIME_TYPES,
};

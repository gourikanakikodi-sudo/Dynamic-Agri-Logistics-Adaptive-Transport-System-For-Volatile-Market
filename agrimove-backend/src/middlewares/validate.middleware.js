'use strict';

/**
 * Zod Validation Middleware Factory
 *
 * Returns an Express middleware that validates req.body against a Zod schema.
 * On failure, it formats Zod's error array into our standard ApiError shape
 * and forwards it to the global error handler — no controller code needed.
 *
 * Usage:
 *   router.post('/register', validate(registerSchema), authController.register);
 *
 * Why validate in middleware, not the controller?
 *   Controllers should only handle clean, validated data. Mixing validation
 *   logic in controllers violates Single Responsibility and bloats them.
 *
 * @param {import('zod').ZodSchema} schema - Zod schema to validate against
 * @param {'body'|'query'|'params'} source - Which part of the request to validate
 */

const { ZodError } = require('zod');
const ApiError = require('../utils/ApiError');
const { HTTP_STATUS } = require('../constants/httpStatus.constants');

const validate = (schema, source = 'body') => (req, res, next) => {
  try {
    // Parse and coerce data — Zod also strips unknown fields by default
    const validated = schema.parse(req[source]);

    // Replace request data with the validated/sanitized version
    req[source] = validated;

    next();
  } catch (err) {
    if (err instanceof ZodError) {
      // Map Zod issues to our standard { field, message } array
      const errors = err.issues.map((issue) => ({
        field: issue.path.join('.') || 'unknown',
        message: issue.message,
      }));

      return next(
        new ApiError(HTTP_STATUS.BAD_REQUEST, 'Validation failed', errors)
      );
    }
    // Non-Zod error — pass to global handler
    next(err);
  }
};

module.exports = validate;

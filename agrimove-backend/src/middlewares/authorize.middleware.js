'use strict';

/**
 * Authorization Middleware (RBAC — Role-Based Access Control)
 *
 * Must be used AFTER authenticate middleware.
 * authenticate() ensures req.user exists.
 * authorize() ensures req.user has the required role.
 *
 * Usage:
 *   // Single role
 *   router.get('/admin/users', authenticate, authorize('ADMIN'), controller.listUsers);
 *
 *   // Multiple roles (OR logic — any of these roles passes)
 *   router.post('/shipments', authenticate, authorize('FARMER', 'BUYER'), controller.create);
 *
 *   // Using role constants (recommended)
 *   const { ROLES } = require('../../constants/roles.constants');
 *   router.get('/fleet', authenticate, authorize(ROLES.LOGISTICS_PROVIDER), controller.getFleet);
 *
 * Design decision: factory function vs class
 *   authorize('ADMIN') returns a middleware function (closure).
 *   This is cleaner than class-based RBAC and perfectly suits Express's
 *   middleware chaining pattern.
 *
 * @param {...string} roles - One or more allowed roles
 * @returns {Function} Express middleware
 */

const ApiError = require('../utils/ApiError');
const { HTTP_STATUS } = require('../constants/httpStatus.constants');

const authorize = (...roles) => (req, _res, next) => {
  // authenticate middleware must run first
  if (!req.user) {
    return next(
      new ApiError(
        HTTP_STATUS.UNAUTHORIZED,
        'Authentication required. Please log in first.'
      )
    );
  }

  if (!roles.includes(req.user.role)) {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        `Access denied. This action requires one of these roles: ${roles.join(', ')}. Your role: ${req.user.role}.`
      )
    );
  }

  next();
};

module.exports = authorize;

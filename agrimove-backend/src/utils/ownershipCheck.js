'use strict';

/**
 * Ownership Check Utilities
 *
 * Centralises all resource ownership verification logic.
 * These checks run in the SERVICE layer — controllers never bypass them.
 *
 * Why service layer (not middleware)?
 *   - The resource must be fetched from DB to check ownership — middleware
 *     would fetch it, then the service would fetch it again (double query).
 *   - Service has full context (providerId, userId) to make the decision.
 *   - Middleware is for cross-cutting concerns; ownership is domain logic.
 *
 * Pattern used throughout Sprint 4:
 *   const vehicle = await Vehicle.findById(vehicleId);
 *   assertExists(vehicle, 'Vehicle');
 *   assertOwnership(vehicle.providerId, req.user.logisticsProviderId, 'Vehicle');
 */

const ApiError = require('./ApiError');
const { HTTP_STATUS } = require('../constants/httpStatus.constants');

/**
 * Throws 404 if a resource is null/undefined.
 *
 * @param {*}      resource    - The fetched document (null if not found)
 * @param {string} resourceName - Human-readable name for the error message
 */
const assertExists = (resource, resourceName = 'Resource') => {
  if (!resource) {
    throw new ApiError(
      HTTP_STATUS.NOT_FOUND,
      `${resourceName} not found.`
    );
  }
};

/**
 * Throws 403 if the actor does not own the resource.
 * Compares as strings to handle ObjectId ↔ string comparison safely.
 *
 * @param {string|ObjectId} resourceOwnerId  - The owner's ID stored on the document
 * @param {string|ObjectId} actorId          - The requesting user/provider's ID
 * @param {string}          resourceName     - For the error message
 */
const assertOwnership = (resourceOwnerId, actorId, resourceName = 'Resource') => {
  if (resourceOwnerId.toString() !== actorId.toString()) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      `Access denied. You do not have permission to modify this ${resourceName}.`
    );
  }
};

/**
 * Throws 422 if a status transition is not in the valid transitions map.
 *
 * @param {string}          currentStatus   - Current status of the entity
 * @param {string}          newStatus       - Requested new status
 * @param {object}          transitionsMap  - e.g. VEHICLE_VALID_TRANSITIONS
 * @param {string}          entityName      - For the error message
 */
const assertValidTransition = (currentStatus, newStatus, transitionsMap, entityName = 'Entity') => {
  const allowed = transitionsMap[currentStatus] || [];
  if (!allowed.includes(newStatus)) {
    throw new ApiError(
      HTTP_STATUS.UNPROCESSABLE_ENTITY,
      `Invalid ${entityName} status transition: ${currentStatus} → ${newStatus}. Allowed: ${allowed.join(', ') || 'none'}.`
    );
  }
};

/**
 * Throws 403 if the requesting user is not an admin or super admin.
 * Used in service layers that are called by multiple roles.
 *
 * @param {string} role - req.user.role
 */
const assertAdmin = (role) => {
  const { ADMIN_ROLES } = require('../constants/roles.constants');
  if (!ADMIN_ROLES.includes(role)) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, 'This action requires Admin privileges.');
  }
};

module.exports = { assertExists, assertOwnership, assertValidTransition, assertAdmin };

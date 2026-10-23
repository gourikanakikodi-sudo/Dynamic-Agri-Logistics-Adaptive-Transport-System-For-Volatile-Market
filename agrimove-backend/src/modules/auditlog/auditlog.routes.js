'use strict';

/**
 * Audit Log Routes — /api/v1/admin/audit-logs
 * Accessible by ADMIN and SUPER_ADMIN only.
 */

const { Router } = require('express');
const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse = require('../../utils/ApiResponse');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize = require('../../middlewares/authorize.middleware');
const { getAuditLogs, getAuditLogById } = require('./auditlog.service');
const { ROLES } = require('../../constants/roles.constants');

const router = Router();
router.use(authenticate);
router.use(authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN));

/**
 * GET /api/v1/admin/audit-logs
 * Query params: page, limit, actorRole, eventType, actorId, targetId, targetModel, dateFrom, dateTo, search, sort, order
 */
router.get('/', asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 20,
    actorId,
    targetId,
    eventType,
    actorRole,
    targetModel,
    dateFrom,
    dateTo,
    search,
    sort,
    order,
  } = req.query;

  const result = await getAuditLogs(
    { actorId, targetId, eventType, actorRole, targetModel, dateFrom, dateTo, search },
    { page: parseInt(page, 10), limit: Math.min(parseInt(limit, 10), 100), sort, order }
  );

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Audit logs fetched.', result)
  );
}));

/**
 * GET /api/v1/admin/audit-logs/:id
 * Query single audit log entry by UUID with actor details.
 */
router.get('/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const logEntry = await getAuditLogById(id);

  if (!logEntry) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Audit log entry not found.');
  }

  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Audit log entry fetched.', logEntry)
  );
}));

module.exports = router;

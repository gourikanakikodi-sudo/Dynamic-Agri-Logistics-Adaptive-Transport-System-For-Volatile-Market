'use strict';

const { Router } = require('express');
const { z } = require('zod');
const { pgPool } = require('../../config/postgres');
const authenticate = require('../../middlewares/authenticate.middleware');
const authorize = require('../../middlewares/authorize.middleware');
const validate = require('../../middlewares/validate.middleware');
const ApiResponse = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { ROLES } = require('../../constants/roles.constants');

const router = Router();
const keyParamsSchema = z.object({
  key: z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/),
}).strict();
const updateSchema = z.object({
  value: z.string().max(1000),
  description: z.string().trim().max(500).optional(),
}).strict();

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.SUPER_ADMIN));

router.get('/', async (_req, res, next) => {
  try {
    const { rows } = await pgPool.query(
      'SELECT key, value, description, updated_at FROM pricing_config ORDER BY key'
    );
    const configs = rows.map((row) => ({
      key: row.key,
      value: row.value,
      description: row.description,
      updatedAt: row.updated_at,
    }));
    res.status(HTTP_STATUS.OK).json(
      new ApiResponse(HTTP_STATUS.OK, 'System configuration fetched.', { configs })
    );
  } catch (error) {
    next(error);
  }
});

router.put('/:key', validate(keyParamsSchema, 'params'), validate(updateSchema), async (req, res, next) => {
  try {
    const { rows } = await pgPool.query(
      `INSERT INTO pricing_config (key, value, description, updated_by)
       VALUES ($1, $2::jsonb, $3, $4)
       ON CONFLICT (key) DO UPDATE SET
         value = EXCLUDED.value,
         description = EXCLUDED.description,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING key, value, description, updated_at`,
      [req.params.key, JSON.stringify(req.body.value), req.body.description || null, req.user._id]
    );
    const row = rows[0];
    res.status(HTTP_STATUS.OK).json(
      new ApiResponse(HTTP_STATUS.OK, 'System configuration saved.', {
        config: {
          key: row.key,
          value: row.value,
          description: row.description,
          updatedAt: row.updated_at,
        },
      })
    );
  } catch (error) {
    next(error);
  }
});

module.exports = router;

'use strict';

const { z } = require('zod');

const zIsoDate = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date - provide an ISO 8601 string');

const analyticsQuerySchema = z.object({
  from: zIsoDate.optional(),
  to:   zIsoDate.optional(),
}).strict().refine((data) => {
  if (!data.from || !data.to) {return true;}
  return new Date(data.from) <= new Date(data.to);
}, {
  message: 'from must be before or equal to to',
  path: ['from'],
});

module.exports = { analyticsQuerySchema };

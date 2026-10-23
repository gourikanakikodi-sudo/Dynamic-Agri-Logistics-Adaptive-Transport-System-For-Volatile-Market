'use strict';

/**
 * Pagination Utility
 *
 * Provides a consistent pagination pattern for all list endpoints.
 * Every list API in AgriMove returns the same pagination envelope.
 *
 * Usage (in a service):
 *   const { data, pagination } = await paginate(Vehicle, query, options);
 *
 * @param {mongoose.Model} Model       - The Mongoose model to query
 * @param {object}         filter      - MongoDB filter object
 * @param {object}         options     - { page, limit, sort, populate, select }
 * @returns {Promise<{ data: object[], pagination: object }>}
 */
const paginate = async (Model, filter = {}, options = {}) => {
  const page  = Math.max(1, parseInt(options.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(options.limit, 10) || 10));
  const skip  = (page - 1) * limit;

  // Build sort object: { field: 1|-1 }
  const sortField = options.sort || 'createdAt';
  const sortOrder = options.order === 'asc' ? 1 : -1;
  const sort      = { [sortField]: sortOrder };

  // Build base query
  let query = Model.find(filter).sort(sort).skip(skip).limit(limit);

  // Optional field projection
  if (options.select) {
    query = query.select(options.select);
  }

  // Optional population (single string, array, or object)
  if (options.populate) {
    const populations = Array.isArray(options.populate)
      ? options.populate
      : [options.populate];
    for (const pop of populations) {
      query = query.populate(pop);
    }
  }

  // Run query + count in parallel for efficiency
  const [data, total] = await Promise.all([
    query.lean(),
    Model.countDocuments(filter),
  ]);

  return {
    data,
    pagination: {
      currentPage:  page,
      totalPages:   Math.ceil(total / limit),
      totalRecords: total,
      limit,
      hasNextPage:  page < Math.ceil(total / limit),
      hasPrevPage:  page > 1,
    },
  };
};

module.exports = { paginate };

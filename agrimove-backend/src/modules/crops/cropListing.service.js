'use strict';

const repository = require('../../db/repositories/crop_listing.repository');
const ApiError = require('../../utils/ApiError');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const { ADMIN_ROLES, ROLES } = require('../../constants/roles.constants');

const list = (actor, query) => repository.list({
  farmerId: actor.role === ROLES.FARMER ? actor._id : undefined,
  status: query.status || (actor.role === ROLES.FARMER || ADMIN_ROLES.includes(actor.role) || actor.role === ROLES.AGENT
    ? undefined
    : 'AVAILABLE'),
  search: query.search,
});

const create = (userId, data) => repository.create(userId, data);

const update = async (actor, id, updates) => {
  if (await repository.hasActiveRequest(id, actor._id)) {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'This produce is reserved by an active shipment and cannot be modified.');
  }
  const listing = await repository.update(id, actor._id, updates);
  if (!listing) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Crop listing not found.');
  }
  return listing;
};

const remove = async (actor, id) => {
  if (await repository.hasActiveRequest(id, actor._id)) {
    throw new ApiError(HTTP_STATUS.CONFLICT, 'This produce is reserved by an active shipment and cannot be deleted.');
  }
  const deleted = await repository.remove(id, actor._id);
  if (!deleted) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Crop listing not found.');
  }
};

module.exports = { list, create, update, remove };

'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');
const service = require('./cropListing.service');

const list = asyncHandler(async (req, res) => {
  const listings = await service.list(req.user, req.query);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Crop listings fetched.', { data: listings })
  );
});

const create = asyncHandler(async (req, res) => {
  const listing = await service.create(req.user._id, req.body);
  res.status(HTTP_STATUS.CREATED).json(
    new ApiResponse(HTTP_STATUS.CREATED, 'Crop listing created.', { listing })
  );
});

const update = asyncHandler(async (req, res) => {
  const listing = await service.update(req.user, req.params.id, req.body);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Crop listing updated.', { listing })
  );
});

const remove = asyncHandler(async (req, res) => {
  await service.remove(req.user, req.params.id);
  res.status(HTTP_STATUS.OK).json(
    new ApiResponse(HTTP_STATUS.OK, 'Crop listing deleted.')
  );
});

module.exports = { list, create, update, remove };

'use strict';

const cropService  = require('./crop.service');
const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse  = require('../../utils/ApiResponse');
const { HTTP_STATUS } = require('../../constants/httpStatus.constants');

const createCrop = asyncHandler(async (req, res) => {
  const crop = await cropService.createCrop(req.body);
  res.status(HTTP_STATUS.CREATED).json(new ApiResponse(HTTP_STATUS.CREATED, 'Crop created.', { crop }));
});

const listCrops = asyncHandler(async (req, res) => {
  const result = await cropService.listCrops(req.query);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Crops fetched.', result));
});

const getCropById = asyncHandler(async (req, res) => {
  const crop = await cropService.getCropById(req.params.id);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Crop fetched.', { crop }));
});

const updateCrop = asyncHandler(async (req, res) => {
  const crop = await cropService.updateCrop(req.params.id, req.body);
  res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, 'Crop updated.', { crop }));
});

module.exports = { createCrop, listCrops, getCropById, updateCrop };

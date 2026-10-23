'use strict';

/**
 * Crop Service — PostgreSQL implementation (Step 5D)
 * All Mongoose operations replaced with CropRepository.
 * Public API (method signatures, returned shapes) unchanged.
 */

const CropRepo    = require('../../db/repositories/crop.repository');
const { assertExists } = require('../../utils/ownershipCheck');
const { HTTP_STATUS }  = require('../../constants/httpStatus.constants');
const ApiError         = require('../../utils/ApiError');

const createCrop = async (data) => {
  const existing = await CropRepo.findByName(data.name);
  if (existing) {
    throw new ApiError(HTTP_STATUS.CONFLICT, `Crop "${data.name}" already exists.`);
  }
  return CropRepo.create(data);
};

const listCrops = async (query) => {
  const { page, limit, sort, order, category, perishabilityLevel, isActive, search } = query;
  return CropRepo.list({ page, limit, sort, order, category, perishabilityLevel, isActive, search });
};

const getCropById = async (id) => {
  const crop = await CropRepo.findById(id);
  assertExists(crop, 'Crop');
  return crop;
};

const updateCrop = async (id, updates) => {
  const existing = await CropRepo.findById(id);
  assertExists(existing, 'Crop');
  const updated = await CropRepo.update(id, updates);
  assertExists(updated, 'Crop');
  return updated;
};

module.exports = { createCrop, listCrops, getCropById, updateCrop };

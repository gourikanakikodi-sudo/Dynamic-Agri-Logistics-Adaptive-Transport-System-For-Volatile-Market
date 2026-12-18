'use strict';

jest.mock('../../src/db/repositories/vehicle.repository', () => ({
  findById: jest.fn(),
  list: jest.fn(),
}));
jest.mock('../../src/db/repositories/provider.repository', () => ({
  findByUserId: jest.fn(),
}));
jest.mock('../../src/db/repositories/driver.repository', () => ({
  findByUserId: jest.fn(),
}));

const VehicleRepo = require('../../src/db/repositories/vehicle.repository');
const ProviderRepo = require('../../src/db/repositories/provider.repository');
const DriverRepo = require('../../src/db/repositories/driver.repository');
const vehicleService = require('../../src/modules/vehicles/vehicle.service');

describe('Agent and driver vehicle access', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not expose fleet listings to an Agent without an active verified provider profile', async () => {
    ProviderRepo.findByUserId.mockResolvedValue(null);

    const result = await vehicleService.listVehicles(
      { page: 1, limit: 10, providerId: 'another-provider' },
      { _id: 'agent-user', role: 'AGENT' }
    );

    expect(result.data).toEqual([]);
    expect(VehicleRepo.list).not.toHaveBeenCalled();
  });

  it('scopes an Agent fleet listing to their own verified provider profile', async () => {
    ProviderRepo.findByUserId.mockResolvedValue({
      _id: 'agent-provider',
      verificationStatus: 'VERIFIED',
      isActive: true,
    });
    VehicleRepo.list.mockResolvedValue({ data: [], pagination: {} });

    await vehicleService.listVehicles(
      { page: 1, limit: 10, providerId: 'another-provider' },
      { _id: 'agent-user', role: 'AGENT' }
    );

    expect(VehicleRepo.list).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'agent-provider' })
    );
  });

  it('allows a Driver to read only their assigned vehicle', async () => {
    VehicleRepo.findById.mockResolvedValue({ id: 'assigned-vehicle' });
    DriverRepo.findByUserId.mockResolvedValue({
      assignedVehicleId: 'assigned-vehicle',
    });

    await expect(
      vehicleService.getVehicleById('assigned-vehicle', {
        _id: 'driver-user',
        role: 'DRIVER',
      })
    ).resolves.toEqual({ id: 'assigned-vehicle' });

    await expect(
      vehicleService.getVehicleById('other-vehicle', {
        _id: 'driver-user',
        role: 'DRIVER',
      })
    ).rejects.toThrow('You can only view your assigned vehicle.');
  });

  it('denies a Driver with no assigned vehicle without throwing a server error', async () => {
    VehicleRepo.findById.mockResolvedValue({ id: 'unassigned-vehicle' });
    DriverRepo.findByUserId.mockResolvedValue({ assignedVehicleId: null });

    await expect(
      vehicleService.getVehicleById('unassigned-vehicle', {
        _id: 'driver-user',
        role: 'DRIVER',
      })
    ).rejects.toThrow('You can only view your assigned vehicle.');
  });
});

'use strict';

jest.mock('../../src/config/postgres', () => ({
  pgPool: { query: jest.fn() },
}));

const { pgPool } = require('../../src/config/postgres');
const CropListingRepo = require('../../src/db/repositories/crop_listing.repository');

describe('CropListingRepository catalogue links', () => {
  beforeEach(() => jest.clearAllMocks());

  it('rejects a listing when its crop ID is absent from the active catalogue', async () => {
    pgPool.query.mockResolvedValueOnce({ rows: [] });

    await expect(CropListingRepo.create('farmer-id', {
      cropId: 'crop-id',
      cropType: 'Ragi',
      quantityKg: 5000,
      askingPricePerKg: 30,
      location: 'Kolar',
      harvestDate: '2026-12-30',
    })).rejects.toMatchObject({
      statusCode: 422,
      message: 'Selected crop is not in the active crop catalogue.',
    });

    expect(pgPool.query).toHaveBeenCalledTimes(1);
    expect(pgPool.query.mock.calls[0][0]).toContain('is_active = TRUE');
  });

  it('persists the selected active catalogue ID', async () => {
    const cropId = 'crop-id';
    pgPool.query
      .mockResolvedValueOnce({ rows: [{ id: cropId, name: 'Tomato' }] })
      .mockResolvedValueOnce({ rows: [{
        id: 'listing-id',
        farmer_id: 'farmer-id',
        crop_id: cropId,
        crop_type: 'Tomato',
        quantity_kg: '5000',
        unit: 'kg',
        asking_price_per_kg: '30',
        location: 'Kolar',
        pickup_lat: null,
        pickup_lng: null,
        description: null,
        status: 'AVAILABLE',
        harvest_date: '2026-12-30',
        created_at: new Date(),
        updated_at: new Date(),
      }] });

    const listing = await CropListingRepo.create('farmer-id', {
      cropId,
      cropType: 'Tomato',
      quantityKg: 5000,
      askingPricePerKg: 30,
      location: 'Kolar',
      harvestDate: '2026-12-30',
    });

    expect(listing.cropId).toBe(cropId);
    expect(pgPool.query.mock.calls[1][1][1]).toBe(cropId);
  });
});

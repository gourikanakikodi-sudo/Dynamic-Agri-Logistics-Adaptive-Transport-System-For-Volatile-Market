'use strict';

jest.mock('../../src/config/postgres', () => ({
  pgPool: { query: jest.fn() },
}));

const { pgPool } = require('../../src/config/postgres');
const BookingRepo = require('../../src/db/repositories/booking.repository');

const ID = '22222222-2222-4222-8222-222222222222';
const makeBookingRow = (overrides = {}) => ({
  id: ID,
  request_id: ID,
  farmer_id: ID,
  vehicle_id: ID,
  provider_id: ID,
  quotation_id: ID,
  estimated_cost: '5000.00',
  final_cost: '5200.00',
  base_price: '4800.00',
  dynamic_multiplier: '1.05',
  pricing_breakdown: { fuel: 1.02 },
  status: 'CONFIRMED',
  matching_mode: 'MULTIFACTOR',
  matching_score: '0.88',
  score_breakdown: { distance: 0.9 },
  rejection_reason: null,
  cancellation_reason: null,
  cancelled_by: null,
  confirmed_at: new Date(),
  rejected_at: null,
  cancelled_at: null,
  completed_at: null,
  notes: 'Handle with care',
  created_at: new Date(),
  updated_at: new Date(),
  ...overrides,
});

describe('BookingRepository — branch coverage', () => {
  beforeEach(() => {
    pgPool.query.mockReset();
  });

  it('findById: returns null when missing, and hydrates optional relations when requested', async () => {
    pgPool.query.mockResolvedValueOnce({ rows: [] });
    expect(await BookingRepo.findById(ID)).toBeNull();

    pgPool.query
      .mockResolvedValueOnce({ rows: [makeBookingRow()] })
      .mockResolvedValueOnce({ rows: [{ id: ID, crop_name: 'Tomato', status: 'OPEN' }] })
      .mockResolvedValueOnce({ rows: [{ id: ID, registration_number: 'MH12AB1234', vehicle_type: 'TRUCK' }] })
      .mockResolvedValueOnce({ rows: [{ id: ID, company_name: 'AgriFleet' }] })
      .mockResolvedValueOnce({ rows: [{ id: ID, full_name: 'Farmer One', email: 'f@test.com' }] });

    const hydrated = await BookingRepo.findById(ID, {
      withRequest: true,
      withVehicle: true,
      withProvider: true,
      withFarmer: true,
    });
    expect(hydrated).toBeTruthy();
    expect(hydrated.id).toBe(ID);

    pgPool.query
      .mockResolvedValueOnce({
        rows: [
          makeBookingRow({
            estimated_cost: null,
            final_cost: null,
            base_price: null,
            dynamic_multiplier: null,
            matching_score: null,
          }),
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const emptyRels = await BookingRepo.findById(ID, {
      withRequest: true,
      withVehicle: true,
      withProvider: true,
      withFarmer: true,
    });
    expect(emptyRels).toBeTruthy();
  });

  it('existsByRequestId: returns true/false based on rows', async () => {
    pgPool.query.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
    expect(await BookingRepo.existsByRequestId(ID)).toBe(true);

    pgPool.query.mockResolvedValueOnce({ rows: [] });
    expect(await BookingRepo.existsByRequestId(ID)).toBe(false);
  });

  it('list: exercises all filter combinations and default args', async () => {
    pgPool.query.mockImplementation(async (sql) => {
      if (/COUNT\(/i.test(sql)) {
        return { rows: [{ count: '1' }] };
      }
      return { rows: [makeBookingRow()] };
    });

    const res = await BookingRepo.list({
      filters: {
        farmerId: ID,
        providerId: ID,
        requestId: ID,
        vehicleId: ID,
        status: 'CONFIRMED',
        statuses: ['CONFIRMED', 'PENDING'],
      },
      options: { page: 2, limit: 10 },
    });
    expect(res).toBeTruthy();

    pgPool.query.mockImplementation(async (sql) => {
      if (/COUNT\(/i.test(sql)) {
        return { rows: [{ count: '0' }] };
      }
      return { rows: [] };
    });
    await BookingRepo.list();
  });

  it('create: uses pgPool by default and accepts an explicit client', async () => {
    pgPool.query.mockResolvedValueOnce({ rows: [makeBookingRow()] });
    const created = await BookingRepo.create({
      requestId: ID,
      farmerId: ID,
      vehicleId: ID,
      providerId: ID,
      estimatedCost: 5000,
    });
    expect(created.id).toBe(ID);

    const mockClient = { query: jest.fn().mockResolvedValueOnce({ rows: [makeBookingRow()] }) };
    await BookingRepo.create(
      {
        requestId: ID,
        farmerId: ID,
        vehicleId: ID,
        providerId: ID,
        quotationId: ID,
        estimatedCost: 5000,
        basePrice: 4800,
        dynamicMultiplier: 1.05,
        pricingBreakdown: { fuel: 1.02 },
        matchingMode: 'NEAREST',
        matchingScore: 0.9,
        scoreBreakdown: { distance: 1.0 },
        status: 'PENDING',
        notes: 'With client',
      },
      mockClient
    );
    expect(mockClient.query).toHaveBeenCalledTimes(1);
  });

  it('updateById: handles empty fields, normal updates, explicit client, and missing row', async () => {
    pgPool.query.mockResolvedValueOnce({ rows: [makeBookingRow()] });
    await BookingRepo.updateById(ID, {});

    pgPool.query.mockResolvedValueOnce({ rows: [] });
    expect(await BookingRepo.updateById(ID, { status: 'CANCELLED', cancellationReason: 'No truck' })).toBeNull();

    const mockClient = { query: jest.fn().mockResolvedValueOnce({ rows: [makeBookingRow({ status: 'COMPLETED' })] }) };
    const updated = await BookingRepo.updateById(
      ID,
      {
        status: 'COMPLETED',
        finalCost: 5300,
        rejectionReason: null,
        cancelledBy: ID,
        confirmedAt: new Date(),
        rejectedAt: new Date(),
        cancelledAt: new Date(),
        completedAt: new Date(),
        notes: 'Done',
      },
      mockClient
    );
    expect(updated.id).toBe(ID);
  });
});
'use strict';

jest.mock('../../src/config/postgres', () => ({
  pgPool: { query: jest.fn() },
}));

const { pgPool } = require('../../src/config/postgres');
const TransportRequestRepo = require('../../src/db/repositories/transport_request.repository');

describe('TransportRequestRepository JSONB updates', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pgPool.query.mockResolvedValue({
      rows: [{
        id: 'request-id',
        matching_results: [{ vehicleId: 'vehicle-id' }],
      }],
    });
  });

  it('serializes matching recommendations as JSON before the JSONB cast', async () => {
    const matchingResults = [{ vehicleId: 'vehicle-id', providerId: 'provider-id' }];

    await TransportRequestRepo.updateById('request-id', {
      status: 'MATCHED',
      matchingResults,
    });

    const [sql, values] = pgPool.query.mock.calls[0];
    expect(sql).toContain('matching_results = $3::jsonb');
    expect(values).toEqual([
      'request-id',
      'MATCHED',
      JSON.stringify(matchingResults),
    ]);
  });
});

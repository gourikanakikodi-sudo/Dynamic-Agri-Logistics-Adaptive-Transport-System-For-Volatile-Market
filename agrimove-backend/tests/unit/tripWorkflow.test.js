'use strict';

const {
  WORKFLOW_STAGE_TO_TRIP_STATUS,
  isNextWorkflowStage,
} = require('../../src/constants/tripWorkflow.constants');

describe('trip workflow stages', () => {
  it('maps granular driver stages to the PostgreSQL trip lifecycle', () => {
    expect(WORKFLOW_STAGE_TO_TRIP_STATUS).toMatchObject({
      EN_ROUTE_PICKUP: 'ACCEPTED',
      AT_PICKUP: 'ACCEPTED',
      PICKED_UP: 'ACCEPTED',
      IN_TRANSIT: 'IN_PROGRESS',
      ARRIVED: 'IN_PROGRESS',
      AT_DELIVERY: 'IN_PROGRESS',
      DELIVERED: 'DELIVERED',
      COMPLETED: 'DELIVERED',
    });
  });

  it('allows only the next driver workflow stage', () => {
    expect(isNextWorkflowStage('ASSIGNED', 'EN_ROUTE_PICKUP')).toBe(true);
    expect(isNextWorkflowStage('EN_ROUTE_PICKUP', 'AT_PICKUP')).toBe(true);
    expect(isNextWorkflowStage('ASSIGNED', 'PICKED_UP')).toBe(false);
    expect(isNextWorkflowStage('COMPLETED', 'ASSIGNED')).toBe(false);
  });
});

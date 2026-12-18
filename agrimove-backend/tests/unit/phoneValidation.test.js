'use strict';

const { zPhone } = require('../../src/utils/zodSchemas');

describe('Indian phone validation', () => {
  it.each([
    ['9876543210', '9876543210'],
    ['09876543210', '9876543210'],
    ['+91 98765 43210', '9876543210'],
  ])('normalizes %s to the stored ten-digit format', (input, expected) => {
    expect(zPhone.parse(input)).toBe(expected);
  });

  it('rejects numbers outside the supported Indian mobile formats', () => {
    expect(zPhone.safeParse('+1 202 555 0100').success).toBe(false);
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { formatHours } from '../src/lib/utils.ts';

test('formats decimal hours as hours and minutes', () => {
  assert.equal(formatHours(6.91), '6h 55m');
  assert.equal(formatHours(8), '8h 0m');
  assert.equal(formatHours(0), '0h 0m');
});

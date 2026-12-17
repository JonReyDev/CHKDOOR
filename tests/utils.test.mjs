import test from 'node:test';
import assert from 'node:assert/strict';
import { formatHours, isValidCurp, normalizeCurp } from '../src/lib/utils.ts';

test('formats decimal hours as hours and minutes', () => {
  assert.equal(formatHours(6.91), '6h 55m');
  assert.equal(formatHours(8), '8h 0m');
  assert.equal(formatHours(0), '0h 0m');
});

test('CURP validation accepts 18-character CURPs with a valid check digit', () => {
  assert.equal(isValidCurp('RENA850101HDFYNN00'), true);
  assert.equal(isValidCurp('gomc900215mdfrrr09'), true);
  assert.equal(normalizeCurp(' rena-850101 hdfynn00 '), 'RENA850101HDFYNN00');
  assert.equal(isValidCurp('RENA850101HDFYNN01'), false);
  assert.equal(isValidCurp('RENA850101HXXYNN00'), false);
  assert.equal(isValidCurp('RENA851301HDFYNN00'), false);
  assert.equal(isValidCurp('RENA850101HDFYNN0'), false);
  assert.equal(isValidCurp(''), false);
});

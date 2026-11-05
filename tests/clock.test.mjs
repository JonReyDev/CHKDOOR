import test from 'node:test';
import assert from 'node:assert/strict';
import { clockAngles, nearestClockAngle } from '../src/lib/clock.ts';
test('clock uses company time, including half-hour offsets', () => {
  const date = new Date('2026-11-05T09:15:30Z');
  assert.deepEqual(clockAngles(date, 'America/Mexico_City'), {hour:97.75, minute:93});
  assert.deepEqual(clockAngles(date, 'Asia/Kolkata'), {hour:82.75, minute:273});
});
test('clock uses twelve at midnight and noon, with fractional hour position', () => {
  assert.deepEqual(clockAngles(new Date('2026-11-05T00:00:00Z'), 'UTC'), {hour:0,minute:0});
  assert.deepEqual(clockAngles(new Date('2026-11-05T12:00:00Z'), 'UTC'), {hour:0,minute:0});
  assert.deepEqual(clockAngles(new Date('2026-11-05T03:30:00Z'), 'UTC'), {hour:105,minute:180});
});
test('hands cross twelve without a reverse revolution and support clock corrections', () => {
  assert.equal(nearestClockAngle(359.9, 0), 360);
  assert.equal(nearestClockAngle(719.9, 0), 720);
  assert.ok(Math.abs(nearestClockAngle(0.1, 359.9) + 0.1) < 1e-9);
});

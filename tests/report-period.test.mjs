import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateJourneys } from '../src/lib/jornada.ts';
import { reportPeriod, summarizeByDepartment, summarizeJourneysByEmployee } from '../src/lib/report-period.ts';

test('weekly report periods run Monday through Sunday', () => {
  assert.deepEqual(reportPeriod('week', '2026-11-27'), {
    startDate: '2026-11-23',
    endDate: '2026-11-29',
  });
});

test('daily report period contains only its selected date', () => {
  assert.deepEqual(reportPeriod('day', '2026-11-27'), {
    startDate: '2026-11-27',
    endDate: '2026-11-27',
  });
});

test('fortnight periods use calendar halves and respect month length', () => {
  assert.deepEqual(reportPeriod('fortnight', '2028-02-05'), {
    startDate: '2028-02-01',
    endDate: '2028-02-15',
  });
  assert.deepEqual(reportPeriod('fortnight', '2028-02-20'), {
    startDate: '2028-02-16',
    endDate: '2028-02-29',
  });
});

test('separate entry and exit pairs stay on separate daily report rows', () => {
  const journeys = calculateJourneys([
    { id: 'in-1', employee_id: 'a', type: 'in', timestamp: '2026-11-27T08:02:00-06:00' },
    { id: 'break-start', employee_id: 'a', type: 'break_start', timestamp: '2026-11-27T12:00:00-06:00', break_paid: false },
    { id: 'break-end', employee_id: 'a', type: 'break_end', timestamp: '2026-11-27T12:20:00-06:00' },
    { id: 'out-1', employee_id: 'a', type: 'out', timestamp: '2026-11-27T17:30:00-06:00' },
    { id: 'in-2', employee_id: 'a', type: 'in', timestamp: '2026-11-27T18:00:00-06:00' },
    { id: 'out-2', employee_id: 'a', type: 'out', timestamp: '2026-11-27T20:00:00-06:00' },
  ], [], [], 'America/Mexico_City');

  assert.equal(journeys.length, 2);
  assert.deepEqual(journeys.map(({ checkIn, checkOut }) => [checkIn, checkOut]), [
    ['2026-11-27T08:02:00-06:00', '2026-11-27T17:30:00-06:00'],
    ['2026-11-27T18:00:00-06:00', '2026-11-27T20:00:00-06:00'],
  ]);
  assert.ok(Math.abs(journeys[0].worked + journeys[0].breakHours - (9 + 28 / 60)) < 1e-9);
  assert.equal(journeys[0].breakHours, 20 / 60);
});

test('employee totals exclude incomplete shifts from worked hours and count them separately', () => {
  assert.deepEqual(summarizeJourneysByEmployee([
    { employeeId: 'a', date: '2026-11-22', worked: 8, allocations: [
      { date: '2026-11-22', worked: 2, ordinary: 2, overtime: 0, double: 0, triple: 0 },
      { date: '2026-11-23', worked: 6, ordinary: 6, overtime: 0, double: 0, triple: 0 },
    ] },
    { employeeId: 'a', date: '2026-11-24', worked: 9, allocations: [
      { date: '2026-11-24', worked: 9, ordinary: 8, overtime: 1, double: 1, triple: 0 },
    ] },
    { employeeId: 'a', date: '2026-11-25', worked: null, allocations: [] },
    { employeeId: 'b', date: '2026-11-27', worked: 7, allocations: [
      { date: '2026-11-27', worked: 7, ordinary: 7, overtime: 0, double: 0, triple: 0 },
    ] },
  ], '2026-11-23', '2026-11-29'), [
    { employeeId: 'a', worked: 15, ordinary: 14, overtime: 1, double: 1, triple: 0, shifts: 2, incomplete: 1 },
    { employeeId: 'b', worked: 7, ordinary: 7, overtime: 0, double: 0, triple: 0, shifts: 1, incomplete: 0 },
  ]);
});

test('department totals aggregate employees and keep employees without a department visible', () => {
  assert.deepEqual(summarizeByDepartment([
    { employeeId: 'a', worked: 8, ordinary: 8, overtime: 0, double: 0, triple: 0, shifts: 1, incomplete: 0 },
    { employeeId: 'b', worked: 6, ordinary: 5, overtime: 1, double: 1, triple: 0, shifts: 1, incomplete: 1 },
    { employeeId: 'c', worked: 4, ordinary: 4, overtime: 0, double: 0, triple: 0, shifts: 1, incomplete: 0 },
  ], new Map([['a', 'Ventas'], ['b', 'Ventas'], ['c', '']])), [
    { department: 'Sin departamento', employees: 1, worked: 4, ordinary: 4, overtime: 0, double: 0, triple: 0, shifts: 1, incomplete: 0 },
    { department: 'Ventas', employees: 2, worked: 14, ordinary: 13, overtime: 1, double: 1, triple: 0, shifts: 2, incomplete: 1 },
  ]);
});

test('a shift crossing Sunday midnight contributes hours to both calendar weeks', () => {
  const journeys = calculateJourneys([
    { id: 'in', employee_id: 'a', type: 'in', timestamp: '2026-10-25T22:00:00-06:00' },
    { id: 'out', employee_id: 'a', type: 'out', timestamp: '2026-10-26T06:00:00-06:00' },
  ], [], [], 'America/Mexico_City');

  assert.deepEqual(summarizeJourneysByEmployee(journeys, '2026-10-26', '2026-11-01'), [
    { employeeId: 'a', worked: 6, ordinary: 5, overtime: 1, double: 1, triple: 0, shifts: 1, incomplete: 0 },
  ]);
});

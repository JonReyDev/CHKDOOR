import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attendanceIncidentCode,
  buildAttendanceDocumentRows,
  csvCell,
  formatBreakSpans,
  formatReportTime,
  isMexicanRfc,
} from '../src/lib/attendance-document.ts';

test('attendance document includes employer, center, and full period before detail rows', () => {
  const rows = buildAttendanceDocumentRows({
    legalName: 'Empresa Ejemplo SA de CV',
    rfc: 'EJE010203AB1',
    imssEmployerRegistration: 'A12-34567-89-0',
    workCenterName: 'Sucursal Centro',
    workCenterAddress: 'Av. Reforma 100, Centro, CDMX',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
  }, [['2026-11-30', 'Mariana']]);

  assert.deepEqual(rows.slice(1, 7), [
    ['Razón social', 'Empresa Ejemplo SA de CV'],
    ['RFC del patrón', 'EJE010203AB1'],
    ['Registro patronal ante el IMSS', 'A12-34567-89-0'],
    ['Centro de trabajo', 'Sucursal Centro'],
    ['Domicilio del centro', 'Av. Reforma 100, Centro, CDMX'],
    ['Periodo', 'Del 2026-11-01 al 2026-11-30'],
  ]);
  assert.deepEqual(rows.at(-1), ['2026-11-30', 'Mariana']);
  assert.ok(rows[9].includes('CURP'));
});

test('RFC validation accepts business and individual Mexican formats', () => {
  assert.equal(isMexicanRfc('EJE010203AB1'), true);
  assert.equal(isMexicanRfc('RENA850101AB1'), true);
  assert.equal(isMexicanRfc('EJE010203'), false);
  assert.equal(isMexicanRfc(' eje010203ab1 '), true);
});

test('incidence output uses the fixed attendance codes', () => {
  assert.equal(attendanceIncidentCode([], true, false, true), 'ASISTENCIA');
  assert.equal(attendanceIncidentCode(['late_arrival'], true, false, true), 'RETARDO');
  assert.equal(attendanceIncidentCode(['missing_check_in'], false, false, true), 'FALTA');
  assert.equal(attendanceIncidentCode(['vacation'], false, false, true), 'VACACIONES');
  assert.equal(attendanceIncidentCode(['sick_leave'], false, false, true), 'INCAPACIDAD');
  assert.equal(attendanceIncidentCode(['permission'], false, false, true), 'PERMISO');
  assert.equal(attendanceIncidentCode([], false, false, false), 'DESCANSO');
});

test('break periods retain exact local minutes and show unmatched starts', () => {
  assert.deepEqual(formatBreakSpans([
    { type: 'break_start', timestamp: '2026-11-27T18:00:00Z' },
    { type: 'break_end', timestamp: '2026-11-27T18:20:00Z' },
    { type: 'break_start', timestamp: '2026-11-27T20:00:00Z' },
  ], 'America/Mexico_City'), {
    starts: '12:00; 14:00',
    ends: '12:20; Sin registro',
  });
});

test('report times preserve local minutes and CSV cells neutralize formulas', () => {
  assert.equal(formatReportTime('2026-11-27T14:02:00.000Z', 'America/Mexico_City'), '08:02');
  assert.equal(csvCell('=1+1'), '"\'=1+1"');
});

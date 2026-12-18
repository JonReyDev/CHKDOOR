import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attendanceIncidentCode,
  buildAttendanceDocumentJson,
  buildAttendanceDocumentPdf,
  buildAttendanceDocumentRows,
  csvCell,
  formatBreakSpans,
  formatReportTime,
  isMexicanRfc,
  serializeAttendanceDocumentJson,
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

const formalHeader = {
  legalName: 'Empresa Ejemplo SA de CV',
  rfc: 'EJE010203AB1',
  imssEmployerRegistration: 'A12-34567-89-0',
  workCenterName: 'Sucursal Centro',
  workCenterAddress: 'Av. Reforma 100, Centro, CDMX',
  startDate: '2026-11-01',
  endDate: '2026-11-30',
};
const formalDetail = [
  '2026-11-30', 'Mariana López', 'EMP-001', 'LOMM900101MDFPRR09', 'Auxiliar',
  'Operaciones', '08:02', '17:05', '13:00', '13:30', 'diurna', '9 h 3 min',
  '8 h 33 min', 'ASISTENCIA', 'Sin observaciones',
  'WhatsApp 5215512345678; mensaje wamid.123', 'Sin correcciones',
];

test('formal JSON carries employer, center, period, CURP and structured records', () => {
  const document = buildAttendanceDocumentJson(formalHeader, [formalDetail], '2026-12-01T12:00:00.000Z');
  assert.equal(document.patron.razonSocial, 'Empresa Ejemplo SA de CV');
  assert.equal(document.patron.rfc, 'EJE010203AB1');
  assert.equal(document.patron.registroPatronalImss, 'A12-34567-89-0');
  assert.equal(document.centroDeTrabajo.nombre, 'Sucursal Centro');
  assert.deepEqual(document.periodo, { desde: '2026-11-01', hasta: '2026-11-30' });
  assert.equal(document.totalRegistros, 1);
  assert.ok(document.columnas.includes('CURP'));
  assert.equal(document.registros[0].nombreCompleto, 'Mariana López');
  assert.equal(document.registros[0].curp, 'LOMM900101MDFPRR09');
  assert.equal(document.registros[0].incidencia, 'ASISTENCIA');
  const parsed = JSON.parse(serializeAttendanceDocumentJson(formalHeader, [formalDetail], '2026-12-01T12:00:00.000Z'));
  assert.deepEqual(parsed, document);
});

test('formal PDF is a real multi-page document with the same formal data', () => {
  const details = Array.from({ length: 80 }, (_, index) => [
    ...formalDetail.slice(0, 2),
    `EMP-${String(index + 1).padStart(3, '0')}`,
    ...formalDetail.slice(3),
  ]);
  const pdf = buildAttendanceDocumentPdf(formalHeader, details);
  const text = Buffer.from(pdf).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.match(text, /REGISTRO DE ASISTENCIA POR CENTRO DE TRABAJO/);
  assert.match(text, /EJE010203AB1/);
  assert.match(text, /LOMM900101MDFPRR09/);
  assert.match(text, /\/Count [2-9]\d* >>/);
  assert.match(text, /P\\341gina 1 de/);
});

test('formal PDF wraps long evidence instead of truncating it', () => {
  const longEvidence = `WhatsApp 5215512345678; mensaje ${'wamid.'.repeat(80)}fin`;
  const detail = [...formalDetail];
  detail[15] = longEvidence;
  const pdf = buildAttendanceDocumentPdf(formalHeader, [detail]);
  const text = Buffer.from(pdf).toString('latin1');
  assert.ok(text.startsWith('%PDF-'));
  assert.match(text, /fin\) Tj/);
});

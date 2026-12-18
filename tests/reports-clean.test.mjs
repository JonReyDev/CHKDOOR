import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

// Limpieza aprobada por Jony (17 dic 2026): fuera la referencia anual,
// fuera el duplicado Empleados CSV (queda Excel) y fuera el botón de
// imprimir toda la pantalla (ya existe el PDF formal por centro).
const reports = readFileSync(new URL('../src/views/ReportsView.tsx', import.meta.url), 'utf8');
const employees = readFileSync(new URL('../src/views/EmployeesView.tsx', import.meta.url), 'utf8');

test('reports no longer has the annual reference section or CSV', () => {
  assert.doesNotMatch(reports, /Referencia anual/);
  assert.doesNotMatch(reports, /exportAnnualReferenceCsv/);
  assert.doesNotMatch(reports, /calculateAnnualWorkCalendar/);
  assert.doesNotMatch(reports, /work-calendar/);
  assert.equal(existsSync(new URL('../src/lib/work-calendar.ts', import.meta.url)), false);
});

test('reports no longer prints the whole screen', () => {
  assert.doesNotMatch(reports, /window\.print/);
  assert.doesNotMatch(reports, /Imprimir \/ guardar PDF/);
});

test('formal register and payroll exports stay', () => {
  assert.match(reports, /Exportar registro por centro CSV/);
  assert.match(reports, /Exportar registro por centro JSON/);
  assert.match(reports, /Exportar registro por centro PDF/);
  assert.match(reports, /Exportar resumen CSV/);
  assert.match(reports, /Incidencias para prenómina CSV/);
  assert.match(reports, /Exportar detalle CSV/);
});

test('employees export is Excel only, import template stays', () => {
  assert.match(employees, /Exportar resultados Excel/);
  assert.match(employees, /exportEmployeeWorkbook/);
  assert.doesNotMatch(employees, /Exportar resultados CSV/);
  assert.doesNotMatch(employees, /function exportEmployees\(\)/);
  // La plantilla de importación CSV no es un reporte: se conserva.
  assert.match(employees, /function downloadTemplate\(\)/);
  assert.match(employees, /Descargar\s+CSV/);
});

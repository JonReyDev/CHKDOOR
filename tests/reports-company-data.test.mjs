import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aprobado por Jony (18 dic 2026): todos los reportes llevan los datos de
// la empresa (razón social, RFC y registro patronal). El registro formal
// por centro ya los traía y bloquea si faltan; los reportes internos los
// llevan como columnas al inicio de cada fila, vacías si aún no están
// capturados, sin bloquear la exportación.
const reports = readFileSync(new URL('../src/views/ReportsView.tsx', import.meta.url), 'utf8');
const employees = readFileSync(new URL('../src/views/EmployeesView.tsx', import.meta.url), 'utf8');

test('reports define company columns from the organization record', () => {
  assert.match(reports, /const companyColumns = \['Empresa', 'RFC', 'Registro patronal'\];/);
  assert.match(reports, /organizationRecord\?\.legal_name \?\? ''/);
  assert.match(reports, /organizationRecord\?\.rfc \?\? ''/);
  assert.match(reports, /organizationRecord\?\.imss_employer_registration \?\? ''/);
  // Los datos salen de la misma consulta que ya usa el registro formal.
  assert.match(reports, /from\('organizations'\)\.select\('legal_name,rfc,imss_employer_registration'\)/);
});

test('daily detail CSV starts with company columns', () => {
  assert.match(reports, /\[\.\.\.companyColumns, 'Departamento','Colaborador','Entrada y salida','Horas','Descanso','Observaciones'\]/);
  assert.match(reports, /\[\.\.\.companyValues, departmentByEmployee\.get\(journey\.employeeId\) \?\? 'Sin departamento', employee,/);
});

test('jornadas detalle CSV starts with company columns', () => {
  assert.match(reports, /\[\.\.\.companyColumns,'Fecha','Departamento','Empleado','CURP','Entrada','Salida'/);
  assert.match(reports, /\.\.\.visible\.map\(\(j\) => \[\.\.\.companyValues,j\.date,/);
});

test('jornadas resumen CSV starts with company columns, TOTAL row included', () => {
  assert.match(reports, /\[\.\.\.companyColumns, 'Periodo', 'Desde', 'Hasta', 'Departamento', 'Empleado', 'CURP'/);
  assert.match(reports, /reportEmployees\.map\(\(employee\) => \[\.\.\.companyValues, periodLabel,/);
  assert.match(reports, /\[\.\.\.companyValues, periodLabel, startDate, endDate, department === 'all' \? 'Todos los departamentos' : department, 'TOTAL', '',/);
});

test('incidencias prenomina CSV starts with company columns', () => {
  assert.match(reports, /\[\.\.\.companyColumns, 'Fecha', 'Departamento', 'Empleado', 'CURP', 'Mnemónico'/);
  assert.match(reports, /payrollIncidents\.map\(\(\{ incident, catalog \}\) => \[\s*\.\.\.companyValues,/);
});

test('report filters apply employee, department, and selected date range', () => {
  assert.match(reports, /<select aria-label="Empleado"/);
  assert.match(reports, /<select aria-label="Departamento"/);
  assert.match(reports, /const employeeMatchesFilters = \(id: string\)/);
  assert.match(reports, /j\.date >= startDate && j\.date <= endDate && employeeMatchesFilters\(j\.employeeId\)/);
  assert.match(reports, /Resumen por departamento/);
});

test('formal register keeps its own company header and blockers', () => {
  assert.match(reports, /legalName: organizationRecord\.legal_name/);
  assert.match(reports, /imssEmployerRegistration: organizationRecord\.imss_employer_registration/);
  assert.match(reports, /Completa la razón social en Configuración\./);
  assert.match(reports, /Exportar registro por centro CSV/);
  assert.match(reports, /Exportar registro por centro JSON/);
  assert.match(reports, /Exportar registro por centro PDF/);
});

test('employees Excel starts with company columns and filter covers them', () => {
  assert.match(employees, /from\("organizations"\)\.select\("legal_name,rfc,imss_employer_registration"\)/);
  assert.match(employees, /const headers = \["Empresa", "RFC", "Registro patronal", "Nombre", "Puesto", "CURP", "WhatsApp", "Estado"\];/);
  assert.match(employees, /filtered\.map\(\(employee\) => \[\.\.\.companyValues, employee\.name,/);
  assert.match(employees, /<autoFilter ref="A1:\$\{columnName\(headers\.length - 1\)\}\$\{rows\.length\}"\/>/);
});

test('import template is not a report and stays without company columns', () => {
  assert.match(employees, /function downloadTemplate\(\)/);
  assert.match(employees, /"Nombre,Puesto,WhatsApp,Estado/);
});


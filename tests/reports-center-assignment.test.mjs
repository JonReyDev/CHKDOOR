import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const reports = readFileSync(new URL('../src/views/ReportsView.tsx', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261217203000_clock_entry_center_assignment.sql', import.meta.url), 'utf8');

test('Reportes lista los movimientos sin centro del periodo', () => {
  assert.match(reports, /uncenteredEntries/);
  assert.match(reports, /Movimientos e incidencias sin centro en este periodo/);
  assert.match(reports, /sin centro/);
});

test('asignar centro anexa corrección trazable, no edita el original', () => {
  assert.match(reports, /assignCenterToUncenteredEntries/);
  assert.match(reports, /correction_of_entry_id: entry\.id/);
  assert.match(reports, /work_center_id: selectedCenter\.id/);
  assert.match(reports, /Asignación histórica de centro de trabajo/);
  assert.doesNotMatch(reports, /from\('clock_entries'\)\.update/);
});

test('incidencias sin centro apuntan a la pantalla Incidencias', () => {
  assert.match(reports, /uncenteredIncidents/);
  assert.match(reports, /pantalla <strong>Incidencias<\/strong>/);
});

test('la migración solo completa el centro si el original no tiene, con admin y motivo', () => {
  assert.match(migration, /original_center is not null/);
  assert.match(migration, /is_org_admin/);
  assert.match(migration, /correction_note/);
  assert.match(migration, /active/);
});

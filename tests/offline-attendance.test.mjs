import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('offline attendance sync includes the required reason and idempotency key', () => {
  const source = read('../src/views/RecordsView.tsx');
  assert.match(source, /correction_note:'Captura registrada sin conexión'/);
  assert.match(source, /offline_client_id:item\.clientId/);
});

test('offline attendance queue is partitioned by authenticated user', () => {
  const source = read('../src/lib/offline-attendance.ts');
  assert.match(source, /userId: string/);
  assert.match(source, /entry\.userId === userId/);
  assert.match(source, /claimLegacyOfflineAttendance/);
  const view = read('../src/views/RecordsView.tsx');
  assert.match(view, /listOfflineAttendance\(userId\)/);
});

test('attendance navigation gives irregular records a distinct route', () => {
  const source = read('../src/App.tsx');
  assert.match(source, /\{ id: "irregular", label: "Registros irregulares"/);
  assert.match(source, /irregularOnly=\{active === "irregular"\}/);
});

test('launch readiness does not advertise unimplemented renewal reminders', () => {
  const source = read('../supabase/functions/launch-readiness/index.ts');
  assert.match(source, /renewalReminders = \{ enabled: false, sent: 0/);
});

test('records filter keeps all-company queries scoped to visible organizations', () => {
  const source = read('../src/views/RecordsView.tsx');
  assert.match(source, /query=selectedCompany==='all'\?query\.in\('organization_id',ids\):query\.eq\('organization_id',selectedCompany\)/);
});

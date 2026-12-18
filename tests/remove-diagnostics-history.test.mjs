import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

// Limpieza aprobada por Jony (18 dic 2026): fuera de la UI del cliente el
// diagnóstico de mensajes no entregados y el historial de cambios de la
// empresa. Sin borrar datos ni tablas: la auditoría en base de datos y el
// historial de soporte en /superuser se quedan.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const settings = read('src/views/CompanySettingsView.tsx');
const app = read('src/App.tsx');
const platform = read('src/views/PlatformAdminView.tsx');
const migration = read('supabase/migrations/20261218140000_platform_support_access.sql');

test('client settings no longer shows the delivery diagnostic', () => {
  assert.doesNotMatch(settings, /WhatsAppDeliveryStatus/);
  assert.doesNotMatch(settings, /Mensajes que no pudieron entregarse/);
  assert.doesNotMatch(settings, /Actualizar diagnóstico/);
  assert.equal(existsSync(new URL('../src/components/WhatsAppDeliveryStatus.tsx', import.meta.url)), false);
  // El código de empresa para WhatsApp se queda.
  assert.match(settings, /CompanyWhatsAppCode/);
});

test('client settings no longer shows the company change history', () => {
  assert.doesNotMatch(settings, /CompanyAudit/);
  assert.doesNotMatch(settings, /Historial de cambios de la empresa/);
  assert.equal(existsSync(new URL('../src/views/CompanyAudit.tsx', import.meta.url)), false);
});

test('superuser, support mode and audit trail stay', () => {
  assert.match(app, /PLATFORM_PATHS = \["\/plataforma", "\/superuser"\]/);
  assert.match(app, /Modo soporte: \{support\.organizationName\}/);
  assert.match(platform, /Historial de administración/);
  assert.match(platform, /support_enter:'Entrada en modo soporte'/);
  assert.match(migration, /insert into public\.platform_audit/);
  assert.match(migration, /'support_enter'/);
  assert.match(migration, /'support_exit'/);
});

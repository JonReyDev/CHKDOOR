import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const view = readFileSync(new URL('../src/views/PlatformAdminView.tsx', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261228180000_platform_admin_trial_purchase_overview.sql', import.meta.url), 'utf8');

test('platform overview shows new company date, trial duration, and purchase status', () => {
  assert.match(view, /\['Empresa','Alta','Propietario','Colaboradores','Prueba','Compra \/ acceso',''\]/);
  assert.match(view, /trialSummary\(company\.trial\)/);
  assert.match(view, /purchaseSummary\(company\)/);
  assert.match(view, /Pagos vigentes/);
  assert.match(view, /En prueba/);
});

test('trial summary shows total duration and days remaining or end date', () => {
  assert.match(view, /const duration=Math\.max\(0,Math\.round\(\(Date\.parse\(trial\.ends_at\)-Date\.parse\(trial\.starts_at\)\)\/86_400_000\)\)/);
  assert.match(view, /quedan \$\{remaining\} · vence/);
  assert.match(view, /días · terminó/);
});

test('purchase summary distinguishes paid, pending, rejected, and no purchase', () => {
  assert.match(view, /if\(company\.entitlement\.status==='paid'\)return 'Pago vigente'/);
  assert.match(view, /if\(company\.latest_payment\?\.status==='pending'\)return 'Cobro pendiente'/);
  assert.match(view, /if\(company\.latest_payment\?\.status==='rejected'\)return 'Cobro rechazado'/);
  assert.match(view, /Sin contratación registrada/);
});

test('overview RPC protects the data and returns trial and latest billing records', () => {
  assert.match(migration, /perform public\.require_platform_admin\(\)/);
  assert.match(migration, /'starts_at',t\.starts_at,'ends_at',t\.ends_at/);
  assert.match(migration, /latest_subscription/);
  assert.match(migration, /latest_payment/);
  assert.match(migration, /'trialing'/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Jony (19 dic 2026): el SPEI manual se retiró como producto el 18 dic,
// pero una solicitud vieja abierta seguía bloqueando el checkout con
// "Hay una solicitud SPEI abierta...". La tabla y el historial se
// conservan; el bloqueo se va.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const migration = read('supabase/migrations/20261219160000_remove_spei_checkout_block.sql');
const panel = read('src/components/BillingPanel.tsx');
const checkout = read('supabase/functions/billing-checkout/index.ts');

test('an old open SPEI request no longer blocks Mercado Pago checkout', () => {
  assert.doesNotMatch(migration, /from public\.billing_spei_requests/);
  assert.doesNotMatch(migration, /solicitud SPEI abierta/);
  // Ni la pantalla ni la Edge Function esconden o bloquean por SPEI.
  assert.doesNotMatch(panel, /spei/i);
  assert.doesNotMatch(checkout, /spei/i);
});

test('historical SPEI data is kept, nothing is deleted', () => {
  assert.doesNotMatch(migration, /drop table|delete from|truncate/i);
});

test('the other checkout guards stay intact', () => {
  assert.match(migration, /auth\.role\(\) <> 'service_role'/);
  assert.match(migration, /El servicio está suspendido\. Contacta a soporte\./);
  assert.match(migration, /status in \('creating','pending','authorized','paused'\)/);
  assert.match(migration, /Ya existe una autorización de Mercado Pago con otro cupo/);
  assert.match(migration, /El cupo debe cubrir a tus colaboradores activos/);
  assert.match(migration, /revoke all on function public\.reserve_billing_checkout\(uuid,text,integer\) from public,anon,authenticated;/);
  assert.match(migration, /grant execute on function public\.reserve_billing_checkout\(uuid,text,integer\) to service_role;/);
});

test('paid period still blocks, active trial still exempt, price intact', () => {
  assert.match(migration, /current_access:=public\.billing_entitlement\(target_org\);/);
  assert.match(migration, /coalesce\(current_access->>'status',''\) <> 'trial'/);
  assert.match(migration, /not coalesce\(\(current_access->>'legacy'\)::boolean,false\)/);
  assert.match(migration, /not coalesce\(\(current_access->>'manual'\)::boolean,false\)/);
  assert.match(migration, /raise exception 'Tu periodo pagado sigue vigente\. Espera al vencimiento para contratar otro paquete\.';/);
  assert.match(migration, /price:=public\.pricing_monthly_amount\(requested_seats\);/);
});

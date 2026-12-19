import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aprobado por Jony (19 dic 2026): poder contratar durante la prueba
// gratis activa, sin abrir el checkout a quien ya tiene un periodo
// pagado vigente ni a una autorización anterior que pueda cobrar.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const panel = read('src/components/BillingPanel.tsx');
const migration = read('supabase/migrations/20261219150000_allow_checkout_during_trial.sql');

test('subscribe button is offered during an active trial', () => {
  assert.match(panel, /const trialActive = access\?\.status === 'trial';/);
  assert.match(panel, /const mayStartSubscription = trialActive \|\| \(!access\?\.active && \(trialExpired \|\| access\?\.status === 'unpaid'\)\);/);
  assert.match(panel, /trialActive \? 'Contratar ahora con Mercado Pago'/);
});

test('paid, manual, legacy and suspended access do not open checkout', () => {
  // La única vía con active=true es el trial; paid/manual/legacy quedan
  // fuera porque exigen !access.active, y suspended no es trial/unpaid.
  const line = panel.match(/const mayStartSubscription = .*;/)[0];
  assert.doesNotMatch(line, /'paid'|'manual'|'legacy'|'suspended'/);
  // Una autorización anterior que puede cobrar sigue escondiendo el bloque.
  assert.match(panel, /owner && !loading && !oldContractMayCharge && mayStartSubscription/);
  assert.match(panel, /acceptedDocuments\.length === 3/);
});

test('trial copy is honest about when the paid month runs', () => {
  // apply_billing_payment recibe starts_at = fecha de aprobación del
  // pago: el mes corre desde el pago, no desde el fin de la prueba.
  assert.match(panel, /tu mes pagado corre desde el día del pago y los días de prueba restantes no se suman al final/);
  assert.doesNotMatch(panel, /después de la prueba/);
  assert.match(panel, /no habrá cargos si no autorizas la suscripción/);
  // Precio intacto.
  assert.match(panel, /\$249 MXN al mes, IVA incluido, hasta 10 colaboradores; cada colaborador adicional cuesta \$29 MXN al mes/);
});

test('reserve_billing_checkout exempts only the trial, not a paid period', () => {
  assert.match(migration, /current_access:=public\.billing_entitlement\(target_org\);/);
  assert.match(migration, /coalesce\(current_access->>'status',''\) <> 'trial'/);
  assert.match(migration, /not coalesce\(\(current_access->>'legacy'\)::boolean,false\)/);
  assert.match(migration, /not coalesce\(\(current_access->>'manual'\)::boolean,false\)/);
  assert.match(migration, /raise exception 'Tu periodo pagado sigue vigente\. Espera al vencimiento para contratar otro paquete\.';/);
});

test('checkout guards stay: service role, SPEI, prior authorization, seats', () => {
  assert.match(migration, /auth\.role\(\) <> 'service_role'/);
  assert.match(migration, /billing_spei_requests where organization_id=target_org and status in \('pending','approved'\)/);
  assert.match(migration, /status in \('creating','pending','authorized','paused'\)/);
  assert.match(migration, /El cupo debe cubrir a tus colaboradores activos/);
  assert.match(migration, /revoke all on function public\.reserve_billing_checkout\(uuid,text,integer\) from public,anon,authenticated;/);
  assert.match(migration, /grant execute on function public\.reserve_billing_checkout\(uuid,text,integer\) to service_role;/);
  assert.match(migration, /price:=public\.pricing_monthly_amount\(requested_seats\);/);
});

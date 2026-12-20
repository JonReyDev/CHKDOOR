import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Precio oficial aprobado por Jony el 19 dic 2026: $289 MXN al mes,
// IVA incluido, hasta 10 colaboradores; adicional desde el 11 a $29
// (11 colaboradores = $318). Sustituye al precio anterior de $249
// solo para contrataciones nuevas; lo histórico no se reescribe.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const plans = read('src/lib/plans.ts');
const pricing = read('src/components/PricingSection.tsx');
const landing = read('src/views/LandingView.tsx');
const panel = read('src/components/BillingPanel.tsx');
const setup = read('src/views/OrganizationSetupView.tsx');
const terms = read('public/terms/index.html');
const migration = read('supabase/migrations/20261219194500_price_289.sql');

test('frontend price constants are 289 base and 29 per additional seat', () => {
  assert.match(plans, /export const INCLUDED_EMPLOYEES = 10;/);
  assert.match(plans, /export const MONTHLY_BASE_PRICE = 289;/);
  assert.match(plans, /export const ADDITIONAL_EMPLOYEE_PRICE = 29;/);
  assert.match(plans, /price: "\$289"/);
  // 11 colaboradores = 289 + 29 = 318.
  assert.equal(289 + Math.max(0, 11 - 10) * 29, 318);
});

test('landing, panel, setup and terms show 289 IVA incluido, not 249', () => {
  assert.match(pricing, /<span>\$<\/span>289/);
  assert.match(landing, /\$289 MXN al mes con IVA para hasta 10 colaboradores; desde el colaborador 11 se agregan \$29 MXN al mes/);
  assert.match(panel, /CHKDor cuesta \$289 MXN al mes, IVA incluido, hasta 10 colaboradores; cada colaborador adicional cuesta \$29 MXN al mes/);
  assert.match(setup, /\$289 MXN al mes con IVA incluido hasta 10 colaboradores\. Desde el colaborador 11, cada adicional cuesta \$29 MXN al mes, IVA incluido\./);
  assert.match(terms, /\$289 MXN por mes, IVA incluido, hasta 10 colaboradores/);
  for (const source of [plans, pricing, landing, panel, setup, terms]) {
    assert.doesNotMatch(source, /\$249|MONTHLY_BASE_PRICE = 249|>249</);
  }
});

test('server pricing charges 289 base and 29 per additional seat', () => {
  assert.match(migration, /create or replace function public\.pricing_monthly_amount\(employee_count integer\)/);
  assert.match(migration, /select 289::numeric \+ greatest\(employee_count - 10, 0\) \* 29::numeric/);
  assert.match(migration, /revoke all on function public\.pricing_monthly_amount\(integer\) from public,anon,authenticated;/);
  assert.match(migration, /grant execute on function public\.pricing_monthly_amount\(integer\) to authenticated,service_role;/);
  // No reescribe suscripciones históricas: la migración no actualiza
  // montos guardados, solo cambia la función de cotización nueva.
  assert.doesNotMatch(migration, /update\s+public\.billing_subscriptions/i);
});

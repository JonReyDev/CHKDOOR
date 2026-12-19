import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 19 dic 2026: contratar en modo prueba dio 400 y la reserva quedó
// atorada en 'creating' escondiendo el botón. Causa: payer_email era
// el correo real del propietario con token TEST- (Mercado Pago exige
// pagador de prueba) y el error de MP se descartaba sin registrarse.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const shared = read('supabase/functions/_shared/billing.ts');
const checkout = read('supabase/functions/billing-checkout/index.ts');
const panel = read('src/components/BillingPanel.tsx');

test('test mode payer is the test buyer, production payer stays the owner', () => {
  assert.match(shared, /if \(!accessToken\.startsWith\('TEST-'\)\) \{/);
  assert.match(shared, /return ownerEmail\.trim\(\);/);
  assert.match(shared, /MERCADOPAGO_TEST_PAYER_EMAIL/);
  assert.match(shared, /Falta configurar MERCADOPAGO_TEST_PAYER_EMAIL en Supabase con el correo de tu comprador de prueba/);
  // El checkout resuelve el pagador antes de reservar y lo usa en la
  // preapproval; ya no manda el correo del propietario directo.
  assert.match(checkout, /const payerEmail = payerEmailForCheckout\(ctx\.userClaims!\.email\);/);
  assert.match(checkout, /payer_email: payerEmail,/);
  assert.doesNotMatch(checkout, /payer_email: ctx\.userClaims!\.email/);
  assert.ok(checkout.indexOf('payerEmailForCheckout') < checkout.indexOf("rpc('reserve_billing_checkout'"));
});

test('Mercado Pago error body is logged and surfaced, not just the status', () => {
  assert.match(shared, /console\.error\('mercadopago_error', method, path\.split\('\?'\)\[0\], response\.status, bodyText\.slice\(0, 1000\)\);/);
  assert.match(shared, /throw new MercadoPagoError\(response\.status, mercadoPagoErrorDetail\(bodyText\)\);/);
  assert.match(shared, /Mercado Pago rechazó la solicitud \(\$\{status\}\)/);
  assert.doesNotMatch(shared, /Mercado Pago respondió \$\{response\.status\}/);
  // El frontend recibe el mensaje con detalle y estado 502.
  assert.match(checkout, /error instanceof MercadoPagoError \? 502 : 503/);
  // La falta del correo de prueba sí se muestra al propietario; el
  // resto de la configuración sigue oculta tras el mensaje genérico.
  assert.match(checkout, /!message\.startsWith\('Falta configurar MERCADOPAGO_TEST_PAYER_EMAIL'\)/);
});

test('a rejected creation frees the reservation instead of sticking in creating', () => {
  assert.match(shared, /update\(\{ status: 'failed' \}\)\s*\n?\s*\.eq\('id', contractId\)\.eq\('status', 'creating'\)/);
  assert.match(checkout, /await failCreatingReservation\(ctx\.supabaseAdmin, contract\.id\)\.catch\(\(\) => \{\}\);/);
  // Conciliación: si MP no conoce la reserva y ya pasaron minutos, se
  // libera; si es reciente, sigue pendiente sin duplicar cobros.
  assert.match(shared, /matches\.length === 0/);
  assert.match(shared, /Date\.now\(\) - createdAt < 5 \* 60 \* 1000/);
  assert.match(shared, /await failCreatingReservation\(db, contract\.id\);\s*\n\s*return null;/);
  assert.match(shared, /matches\.length > 1/);
});

test('stuck creating reservations can be released from the panel flow', () => {
  // Antes de reservar, el checkout concilia un 'creating' anterior.
  assert.match(checkout, /openContract\?\.status === 'creating' && !openContract\.provider_id/);
  // Cancelar sin provider_id ya no truena: libera o cancela en MP.
  assert.doesNotMatch(checkout, /Primero actualiza el estado para conciliar la creación pendiente/);
  assert.match(checkout, /El intento pendiente no se creó en Mercado Pago y quedó liberado\. Ya puedes contratar de nuevo\./);
  // El panel nombra el intento pendiente y ofrece liberarlo.
  assert.match(panel, /Intento de contratación pendiente\./);
  assert.match(panel, /Liberar intento pendiente/);
  assert.match(panel, /legacyContract\?\.status === 'creating' \? 'Liberar intento pendiente' : 'Cancelar renovación anterior'/);
  // Tras un error de checkout el panel recarga el estado para que el
  // botón de contratar vuelva a salir sin recargar la página.
  assert.match(panel, /No se pudo iniciar el pago\.'\); setRevision\(value => value \+ 1\);/);
});

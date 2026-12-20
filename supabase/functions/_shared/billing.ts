import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

export type Contract = { id: string; organization_id: string; plan_id: string; seats: number; monthly_amount: number; provider_id: string | null; status: string; checkout_url: string | null; payment_method?: string; created_at?: string };
export type MPSubscription = { id: string; external_reference: string; status: string; init_point?: string; last_modified: string; auto_recurring: { transaction_amount: number; currency_id: string; frequency: number; frequency_type: string } };
export type Invoice = { id: number; preapproval_id: string; debit_date: string; payment?: { id: number; status: string } };
export type Payment = { id: number; status: string; transaction_amount: number; transaction_amount_refunded?: number; currency_id: string; date_last_updated: string; date_approved?: string };
export function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`Falta configurar ${name}.`);
  return value;
}
export class MercadoPagoError extends Error {
  status: number;
  constructor(status: number, detail: string) {
    super(`Mercado Pago rechazó la solicitud (${status})${detail ? `: ${detail}` : ''}.`);
    this.status = status;
  }
}
export function mercadoPagoErrorDetail(bodyText: string): string {
  try {
    const body = JSON.parse(bodyText) as { message?: unknown; error?: unknown; cause?: Array<{ description?: unknown; code?: unknown }> };
    const cause = Array.isArray(body.cause) ? body.cause[0] : undefined;
    const detail = [body.message, cause?.description, body.error, cause?.code]
      .find(value => typeof value === 'string' && value.trim()) as string | undefined;
    return (detail ?? '').trim().slice(0, 300);
  } catch {
    return bodyText.trim().slice(0, 300);
  }
}
export async function mp<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`https://api.mercadopago.com${path}`, {
    method, headers: { Authorization: `Bearer ${requiredEnv('MERCADOPAGO_ACCESS_TOKEN')}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) {
    // El cuerpo de error de Mercado Pago es la única pista de la causa
    // (p. ej. payer_email inválido en modo prueba); sin registrarlo el
    // frontend solo veía "400". Nunca incluye el access token.
    const bodyText = await response.text().catch(() => '');
    console.error('mercadopago_error', method, path.split('?')[0], response.status, bodyText.slice(0, 1000));
    throw new MercadoPagoError(response.status, mercadoPagoErrorDetail(bodyText));
  }
  return await response.json() as T;
}
export function resolvePayerEmail(ownerEmail: string | undefined, accessToken: string, testPayerEmail: string | undefined): string {
  // En modo prueba (token TEST-) Mercado Pago exige que el pagador sea
  // un usuario de prueba; con el correo real del propietario la
  // creación de la suscripción se rechaza con 400. La variable solo
  // aplica con token TEST-: en producción (APP_USR-) el pagador sigue
  // siendo el propietario aunque la variable siga configurada.
  if (!accessToken.startsWith('TEST-')) {
    if (!ownerEmail?.trim()) throw new Error('No se pudo identificar el correo del propietario.');
    return ownerEmail.trim();
  }
  const testEmail = testPayerEmail?.trim();
  if (!testEmail) throw new Error('Falta configurar MERCADOPAGO_TEST_PAYER_EMAIL en Supabase con el correo de tu comprador de prueba de Mercado Pago para poder probar el cobro.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail)) throw new Error('MERCADOPAGO_TEST_PAYER_EMAIL no es un correo válido. Pon el correo de tu comprador de prueba de Mercado Pago.');
  return testEmail;
}
export function payerEmailForCheckout(ownerEmail: string | undefined): string {
  return resolvePayerEmail(ownerEmail, requiredEnv('MERCADOPAGO_ACCESS_TOKEN'), Deno.env.get('MERCADOPAGO_TEST_PAYER_EMAIL'));
}
export async function failCreatingReservation(db: SupabaseClient, contractId: string) {
  // Libera una reserva que nunca llegó a crearse en Mercado Pago para
  // que no bloquee reintentos: 'failed' ya existe en el esquema y no
  // cuenta como autorización abierta.
  const { error } = await db.from('billing_subscriptions').update({ status: 'failed' })
    .eq('id', contractId).eq('status', 'creating');
  if (error) throw new Error('No se pudo liberar la reserva pendiente.');
}
export function checkoutURL(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Mercado Pago no devolvió el enlace de cobro.');
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.hostname !== 'www.mercadopago.com.mx' || !url.pathname.startsWith('/subscriptions/checkout')) throw new Error('Enlace de cobro inesperado.');
  return url.href;
}
export function nextMonth(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('Fecha de cobro inválida.');
  const day = date.getUTCDate();
  date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + 1);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.toISOString();
}
export function validateSubscription(remote: MPSubscription, local: Contract) {
  const recurring = remote.auto_recurring;
  if (remote.external_reference !== local.id || (local.provider_id && remote.id !== local.provider_id)
    || recurring.currency_id !== 'MXN' || Number(recurring.transaction_amount) !== Number(local.monthly_amount)
    || recurring.frequency !== 1 || recurring.frequency_type !== 'months'
    || !['pending', 'authorized', 'paused', 'cancelled'].includes(remote.status)
    || !Number.isFinite(Date.parse(remote.last_modified))) throw new Error('La suscripción no coincide con el contrato.');
}
export async function storeSubscription(db: SupabaseClient, contract: Contract, remote: MPSubscription) {
  validateSubscription(remote, contract);
  const url = remote.init_point ? checkoutURL(remote.init_point) : null;
  const { error } = await db.from('billing_subscriptions').update({
    provider_id: remote.id, status: remote.status, checkout_url: url, provider_updated_at: remote.last_modified,
  }).eq('id', contract.id).or(`provider_updated_at.is.null,provider_updated_at.lte.${remote.last_modified}`);
  if (error) throw new Error('No se pudo guardar la suscripción.');
}
export async function applyInvoice(db: SupabaseClient, invoice: Invoice) {
  if (!invoice.payment?.id) return;
  if (typeof invoice.preapproval_id !== 'string' || !invoice.preapproval_id.trim()) throw new Error('Factura sin suscripción asociada.');
  const { data: contract, error } = await db.from('billing_subscriptions').select('*').eq('provider_id', invoice.preapproval_id).maybeSingle();
  if (error) throw new Error('No se pudo consultar el contrato.');
  if (!contract || contract.provider_id !== invoice.preapproval_id) throw new Error('Contrato todavía no vinculado. Reintentar.');
  const payment = await mp<Payment>(`/v1/payments/${encodeURIComponent(String(invoice.payment.id))}`);
  if (String(payment.id) !== String(invoice.payment.id)) throw new Error('Pago inesperado.');
  if (['pending', 'authorized', 'in_process', 'in_mediation', 'rejected', 'cancelled'].includes(payment.status)) return;
  const refundedAmount = Number(payment.transaction_amount_refunded ?? 0);
  const approvedAt = Date.parse(payment.date_approved ?? '');
  const modifiedAt = Date.parse(payment.date_last_updated);
  if (!['approved', 'refunded', 'charged_back'].includes(payment.status)
    || payment.currency_id !== 'MXN'
    || Number(payment.transaction_amount) !== Number(contract.monthly_amount)
    || !Number.isFinite(refundedAmount)
    || refundedAmount < 0
    || !Number.isFinite(approvedAt)
    || !Number.isFinite(modifiedAt)
    || approvedAt > modifiedAt) throw new Error('Pago inesperado.');
  const starts = new Date(approvedAt);
  const { error: saveError } = await db.rpc('apply_billing_payment', {
    payment_id: String(payment.id), contract_id: contract.id,
    payment_status: refundedAmount > 0 ? 'refunded' : payment.status,
    payment_amount: payment.transaction_amount, starts_at: starts.toISOString(),
    ends_at: nextMonth(starts.toISOString()), modified_at: payment.date_last_updated,
  });
  if (saveError) throw new Error('No se pudo guardar el pago.');
}
export async function syncContract(db: SupabaseClient, contract: Contract): Promise<MPSubscription | null> {
  let remote: MPSubscription;
  if (contract.provider_id) remote = await mp<MPSubscription>(`/preapproval/${encodeURIComponent(contract.provider_id)}`);
  else {
    const search = await mp<{ results: MPSubscription[] }>(`/preapproval/search?external_reference=${contract.id}`);
    const matches = search.results.filter(row => row.external_reference === contract.id);
    if (matches.length > 1) throw new Error('La creación está pendiente de conciliación. No generes un segundo cobro.');
    if (matches.length === 0) {
      // Mercado Pago no conoce esta reserva: la creación fue rechazada
      // o nunca llegó. Si es reciente puede seguir en curso en otra
      // petición; si ya pasaron minutos, se libera como fallida para
      // poder reintentar en vez de quedar atorada en 'creating'.
      const createdAt = Date.parse(contract.created_at ?? '');
      if (Number.isFinite(createdAt) && Date.now() - createdAt < 5 * 60 * 1000) {
        throw new Error('La creación está pendiente de conciliación. Espera unos minutos y vuelve a intentarlo.');
      }
      await failCreatingReservation(db, contract.id);
      return null;
    }
    remote = matches[0];
  }
  await storeSubscription(db, contract, remote);
  // Scan all invoice pages so a missed webhook is recoverable after many
  // billing cycles. Only current/recent periods can alter today's entitlement.
  for (let offset = 0; offset < 10000; offset += 50) {
    const invoices = await mp<{ results: Invoice[]; paging?: { total: number } }>(`/authorized_payments/search?preapproval_id=${encodeURIComponent(remote.id)}&limit=50&offset=${offset}`);
    for (const invoice of invoices.results) {
      if (invoice.preapproval_id !== remote.id) throw new Error('Factura de otra suscripción.');
      if (Date.parse(nextMonth(invoice.debit_date)) > Date.now()) await applyInvoice(db, invoice);
    }
    if (invoices.results.length < 50 || (invoices.paging && offset + invoices.results.length >= invoices.paging.total)) return remote;
  }
  throw new Error('La conciliación excedió el límite de facturas. Revisión manual requerida.');
}

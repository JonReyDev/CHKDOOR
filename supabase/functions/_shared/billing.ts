import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

export type Contract = { id: string; organization_id: string; plan_id: string; seats: number; monthly_amount: number; provider_id: string | null; status: string; checkout_url: string | null; payment_method?: string };
export type MPSubscription = { id: string; external_reference: string; status: string; init_point?: string; last_modified: string; auto_recurring: { transaction_amount: number; currency_id: string; frequency: number; frequency_type: string } };
export type Invoice = { id: number; preapproval_id: string; debit_date: string; payment?: { id: number; status: string } };
export type Payment = { id: number; status: string; transaction_amount: number; transaction_amount_refunded?: number; currency_id: string; date_last_updated: string; date_approved?: string };
export function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`Falta configurar ${name}.`);
  return value;
}
export async function mp<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`https://api.mercadopago.com${path}`, {
    method, headers: { Authorization: `Bearer ${requiredEnv('MERCADOPAGO_ACCESS_TOKEN')}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`Mercado Pago respondió ${response.status}.`);
  return await response.json() as T;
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
export async function syncContract(db: SupabaseClient, contract: Contract) {
  let remote: MPSubscription;
  if (contract.provider_id) remote = await mp<MPSubscription>(`/preapproval/${encodeURIComponent(contract.provider_id)}`);
  else {
    const search = await mp<{ results: MPSubscription[] }>(`/preapproval/search?external_reference=${contract.id}`);
    const matches = search.results.filter(row => row.external_reference === contract.id);
    if (matches.length !== 1) throw new Error('La creación está pendiente de conciliación. No generes un segundo cobro.');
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

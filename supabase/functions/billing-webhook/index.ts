import { withSupabase } from 'npm:@supabase/server@1';
import { WebhookSignatureValidator } from 'npm:mercadopago@3.6.1';
import { applyInvoice, mp, requiredEnv, storeSubscription, type Invoice, type MPSubscription } from '../_shared/billing.ts';

// Public provider callback: the provider HMAC is verified before any DB access.
export default {
  fetch: withSupabase({ auth: 'none' }, async (request, ctx) => {
    if (request.method !== 'POST') return Response.json({ error: 'Método no permitido.' }, { status: 405 });
    const url = new URL(request.url);
    const id = url.searchParams.get('data.id');
    if (!request.headers.get('x-request-id') || !id || !/^[a-zA-Z0-9_-]{1,120}$/.test(id)) return Response.json({ error: 'Identificador inválido.' }, { status: 400 });
    let secret: string;
    try { secret = requiredEnv('MERCADOPAGO_WEBHOOK_SECRET'); } catch { return Response.json({ error: 'Webhook sin configurar.' }, { status: 503 }); }
    try {
      WebhookSignatureValidator.validate({ xSignature: request.headers.get('x-signature') ?? '', xRequestId: request.headers.get('x-request-id') ?? '', dataId: id.toLowerCase(), secret });
    } catch { return Response.json({ error: 'Firma inválida.' }, { status: 401 }); }
    let payload;
    try { payload = await request.json(); } catch { return Response.json({ error: 'JSON inválido.' }, { status: 400 }); }
    if (String(payload.data?.id).toLowerCase() !== id.toLowerCase()) return Response.json({ error: 'Identificador inconsistente.' }, { status: 400 });
    try {
      if (payload.type === 'subscription_preapproval') {
        const remote = await mp<MPSubscription>(`/preapproval/${encodeURIComponent(id)}`);
        const { data: contract, error } = await ctx.supabaseAdmin.from('billing_subscriptions').select('*').eq('id', remote.external_reference).maybeSingle();
        if (error) throw new Error('Error de consulta.');
        if (contract) await storeSubscription(ctx.supabaseAdmin, contract, remote);
      } else if (payload.type === 'subscription_authorized_payment') {
        const invoice = await mp<Invoice>(`/authorized_payments/${encodeURIComponent(id)}`);
        if (String(invoice.id) !== id) throw new Error('Factura inesperada.');
        await applyInvoice(ctx.supabaseAdmin, invoice);
      } else if (payload.type === 'payment') {
        const invoices = await mp<{ results: Invoice[] }>(`/authorized_payments/search?payment_id=${encodeURIComponent(id)}`);
        for (const invoice of invoices.results) {
          if (String(invoice.payment?.id) !== id) throw new Error('Pago inesperado.');
          await applyInvoice(ctx.supabaseAdmin, invoice);
        }
      }
      return Response.json({ received: true });
    } catch (error) {
      console.error('billing_webhook_failed', error instanceof Error ? error.message : 'unknown');
      return Response.json({ error: 'No se pudo conciliar. Reintentar.' }, { status: 503 });
    }
  }),
};

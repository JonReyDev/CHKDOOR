import { withSupabase } from 'npm:@supabase/server@1';
import { mp, requiredEnv, storeSubscription, type Contract, type MPSubscription } from '../_shared/billing.ts';

export default {
  fetch: withSupabase({ auth: 'user' }, async (request, ctx) => {
    if (request.method !== 'POST') return Response.json({ error: 'Método no permitido.' }, { status: 405 });
    let input: { organizationId?: unknown; action?: unknown };
    try { input = await request.json(); } catch { return Response.json({ error: 'Solicitud inválida.' }, { status: 400 }); }
    const { organizationId, action } = input;
    if (typeof organizationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(organizationId) || !['checkout', 'cancel'].includes(String(action))) {
      return Response.json({ error: 'Solicitud inválida.' }, { status: 400 });
    }
    const { data: member, error: memberError } = await ctx.supabase.from('organization_members')
      .select('role').eq('organization_id', organizationId).eq('user_id', ctx.userClaims!.id).maybeSingle();
    if (memberError) return Response.json({ error: 'No se pudo verificar el acceso.' }, { status: 503 });
    if (member?.role !== 'owner') return Response.json({ error: 'Solo el propietario puede administrar los cobros.' }, { status: 403 });

    try {
      if (action === 'checkout') {
        requiredEnv('MERCADOPAGO_ACCESS_TOKEN');
        const seats = Number(input['seats']);
        if (!Number.isInteger(seats) || seats < 1 || seats > 100000) return Response.json({ error: 'Indica un cupo válido.' }, { status: 400 });
        const { data, error } = await ctx.supabaseAdmin.rpc('reserve_billing_checkout', {
          target_org: organizationId, requested_plan: 'empresa', requested_seats: seats,
        });
        if (error) return Response.json({ error: error.message }, { status: 409 });
        const contract = (data as { subscription?: Contract } | null)?.subscription;
        if (!contract?.id) throw new Error('No se pudo reservar la suscripción.');
        let remote: MPSubscription;
        if (contract.provider_id) {
          remote = await mp<MPSubscription>(`/preapproval/${encodeURIComponent(contract.provider_id)}`);
          if (remote.status === 'authorized') {
            await storeSubscription(ctx.supabaseAdmin, contract, remote);
            return Response.json({ error: 'Esta suscripción ya está autorizada. Los cargos se administran desde Mercado Pago.' }, { status: 409 });
          }
        } else {
          const appUrl = requiredEnv('BILLING_APP_URL').replace(/\/$/, '');
          remote = await mp<MPSubscription>('/preapproval', 'POST', {
            reason: 'Suscripción mensual CHKDor',
            external_reference: contract.id,
            payer_email: ctx.userClaims!.email,
            back_url: `${appUrl}/configuracion?billing=return`,
            auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: Number(contract.monthly_amount), currency_id: 'MXN' },
            status: 'pending',
          });
        }
        await storeSubscription(ctx.supabaseAdmin, contract, remote);
        const checkoutUrl = remote.init_point ?? contract.checkout_url;
        if (!checkoutUrl) throw new Error('Mercado Pago no devolvió el enlace de autorización.');
        const parsedCheckout = new URL(checkoutUrl);
        if (parsedCheckout.protocol !== 'https:' || parsedCheckout.hostname !== 'www.mercadopago.com.mx' || !parsedCheckout.pathname.startsWith('/subscriptions/checkout')) {
          throw new Error('Mercado Pago devolvió un enlace de autorización inesperado.');
        }
        return Response.json({ checkoutUrl });
      }
      requiredEnv('MERCADOPAGO_ACCESS_TOKEN');
      const { data: contracts, error } = await ctx.supabaseAdmin.from('billing_subscriptions').select('*')
        .eq('organization_id', organizationId).eq('payment_method', 'mercadopago')
        .in('status', ['creating', 'pending', 'authorized', 'paused']).order('created_at', { ascending: false }).limit(20);
      if (error) throw new Error('No se pudo consultar la autorización anterior.');
      const activeContracts = (contracts ?? []) as Contract[];
      if (!activeContracts.length) return Response.json({ error: 'No hay una autorización anterior que cancelar.' }, { status: 404 });
      let cancelled = 0;
      for (const contract of activeContracts) {
        if (!contract.provider_id) return Response.json({ error: 'Una autorización anterior no tiene identificador de proveedor. Contacta a soporte para revisarla.' }, { status: 409 });
        const remote = await mp<MPSubscription>(`/preapproval/${encodeURIComponent(contract.provider_id)}`, 'PUT', { status: 'cancelled' });
        await storeSubscription(ctx.supabaseAdmin, contract, remote);
        if (remote.status !== 'cancelled') return Response.json({ error: 'Mercado Pago no confirmó todas las cancelaciones. Revisa las autorizaciones directamente con el proveedor.' }, { status: 502 });
        cancelled++;
      }
      return Response.json({ cancelled: true, count: cancelled, message: 'Las renovaciones anteriores quedaron canceladas en Mercado Pago.' });
    } catch (error) {
      console.error('legacy_billing_cancel_failed', error instanceof Error ? error.message : 'unknown');
      return Response.json({ error: 'No se pudo confirmar la cancelación. Revisa Mercado Pago o contacta a soporte.' }, { status: 503 });
    }
  }),
};

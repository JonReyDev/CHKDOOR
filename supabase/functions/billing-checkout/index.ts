import { withSupabase } from 'npm:@supabase/server@1';
import { checkoutURL, mp, requiredEnv, storeSubscription, syncContract, type Contract, type MPSubscription } from '../_shared/billing.ts';

export default {
  fetch: withSupabase({ auth: 'user' }, async (request, ctx) => {
    if (request.method !== 'POST') return Response.json({ error: 'Método no permitido.' }, { status: 405 });
    let input;
    try { input = await request.json(); } catch { return Response.json({ error: 'Solicitud inválida.' }, { status: 400 }); }
    const { organizationId, action, plan, seats } = input;
    if (typeof organizationId !== 'string' || !['checkout', 'refresh', 'cancel'].includes(action)) return Response.json({ error: 'Solicitud inválida.' }, { status: 400 });
    const { data: member, error: memberError } = await ctx.supabase.from('organization_members').select('role').eq('organization_id', organizationId).eq('user_id', ctx.userClaims!.id).maybeSingle();
    if (memberError) return Response.json({ error: 'No se pudo verificar el acceso.' }, { status: 503 });
    if (member?.role !== 'owner') return Response.json({ error: 'Solo el propietario puede administrar los cobros.' }, { status: 403 });
    if (action === 'refresh' && Deno.env.get('MERCADOPAGO_CHECKOUT_ENABLED')?.trim() !== 'true') {
      return Response.json({ error: 'La conciliación de Mercado Pago está desactivada.' }, { status: 503 });
    }
    try {
      requiredEnv('MERCADOPAGO_ACCESS_TOKEN');
      if (action === 'checkout') {
        if (Deno.env.get('MERCADOPAGO_CHECKOUT_ENABLED')?.trim() !== 'true') {
          return Response.json({ error: 'El checkout de Mercado Pago sigue desactivado. Configura sus secretos de prueba y habilita MERCADOPAGO_CHECKOUT_ENABLED en Supabase.' }, { status: 503 });
        }
        requiredEnv('MERCADOPAGO_WEBHOOK_SECRET');
        const origin = new URL(requiredEnv('BILLING_APP_URL'));
        if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.username || origin.password || origin.search || origin.hash) throw new Error('BILLING_APP_URL debe ser el origen HTTPS del sitio.');
        if (!['basico', 'empresa'].includes(plan) || !Number.isInteger(seats) || seats < 1 || seats > 100000 || (plan === 'basico' && seats > 25)) return Response.json({ error: 'Selecciona un paquete y cantidad válidos.' }, { status: 400 });
        const { data: reservation, error } = await ctx.supabaseAdmin.rpc('reserve_billing_checkout', { target_org: organizationId, requested_plan: plan, requested_seats: seats });
        if (error) return Response.json({ error: error.message }, { status: 409 });
        const contract = reservation.subscription as Contract;
        if (!reservation.created) {
          if (contract.status === 'pending' && contract.checkout_url) return Response.json({ url: checkoutURL(contract.checkout_url) });
          return Response.json({ error: contract.status === 'creating' ? 'Hay una creación pendiente. Usa Actualizar estado para conciliarla.' : 'Ya tienes una suscripción. Cancélala antes de contratar otra.' }, { status: 409 });
        }
        const remote = await mp<MPSubscription>('/preapproval', 'POST', {
          reason: `CHKDOOR ${plan === 'basico' ? 'Básico' : 'Empresa'} · ${seats} colaboradores`,
          external_reference: contract.id, payer_email: ctx.userClaims!.email,
          auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: Number(contract.monthly_amount), currency_id: 'MXN' },
          back_url: `${origin.origin}/login?billing=return`, status: 'pending',
        });
        await storeSubscription(ctx.supabaseAdmin, contract, remote);
        return Response.json({ url: checkoutURL(remote.init_point) });
      }

      const { data: contracts, error } = await ctx.supabaseAdmin.from('billing_subscriptions').select('*').eq('organization_id', organizationId).eq('payment_method', 'mercadopago').order('created_at', { ascending: false }).limit(1);
      if (error) throw new Error('No se pudo consultar la contratación.');
      const contract = contracts?.[0] as Contract | undefined;
      if (!contract) return Response.json({ refreshed: true });
      if (action === 'cancel') {
        if (!contract.provider_id) throw new Error('Primero actualiza el estado para conciliar la creación pendiente.');
        const remote = await mp<MPSubscription>(`/preapproval/${encodeURIComponent(contract.provider_id)}`, 'PUT', { status: 'cancelled' });
        await storeSubscription(ctx.supabaseAdmin, contract, remote);
      } else await syncContract(ctx.supabaseAdmin, contract);
      return Response.json({ refreshed: true });
    } catch (error) {
      console.error('billing_action_failed', error instanceof Error ? error.message : 'unknown');
      const message = error instanceof Error ? error.message : 'No se pudo completar la solicitud.';
      return Response.json({ error: message.startsWith('Falta configurar') || message.startsWith('BILLING_APP_URL') ? 'El cobro aún no está disponible. Contacta a soporte.' : message }, { status: 503 });
    }
  }),
};

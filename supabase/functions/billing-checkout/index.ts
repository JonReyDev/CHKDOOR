import { withSupabase } from 'npm:@supabase/server@1';
import { MercadoPagoError, checkoutURL, failCreatingReservation, mp, payerEmailForCheckout, requiredEnv, storeSubscription, syncContract, type Contract, type MPSubscription } from '../_shared/billing.ts';

export default {
  fetch: withSupabase({ auth: 'user' }, async (request, ctx) => {
    if (request.method !== 'POST') return Response.json({ error: 'Método no permitido.' }, { status: 405 });
    let input;
    try { input = await request.json(); } catch { return Response.json({ error: 'Solicitud inválida.' }, { status: 400 }); }
    const { organizationId, action, seats } = input ?? {};
    if (typeof organizationId !== 'string' || !['checkout', 'refresh', 'cancel'].includes(action)) return Response.json({ error: 'Solicitud inválida.' }, { status: 400 });
    if (action === 'checkout' && (typeof input.payerEmail !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.payerEmail.trim()))) {
      return Response.json({ error: 'Escribe el correo asociado a tu cuenta de Mercado Pago.' }, { status: 400 });
    }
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
        if (!Number.isInteger(seats) || seats < 1 || seats > 100000) return Response.json({ error: 'Selecciona una cantidad válida de colaboradores.' }, { status: 400 });
        // Mercado Pago requiere que payer_email corresponda a una cuenta
        // activa del mismo entorno que la cuenta cobradora.
        const payerEmail = payerEmailForCheckout(input.payerEmail);
        // Si un intento anterior quedó en 'creating' sin crearse en
        // Mercado Pago, concílialo y libéralo para poder reintentar.
        const { data: openContracts } = await ctx.supabaseAdmin.from('billing_subscriptions').select('*').eq('organization_id', organizationId).eq('payment_method', 'mercadopago').order('created_at', { ascending: false }).limit(1);
        const openContract = openContracts?.[0] as Contract | undefined;
        if (openContract?.status === 'creating' && !openContract.provider_id) {
          try { await syncContract(ctx.supabaseAdmin, openContract); } catch { /* La reserva de abajo reporta la creación pendiente. */ }
        }
        const { data: reservation, error } = await ctx.supabaseAdmin.rpc('reserve_billing_checkout', { target_org: organizationId, requested_plan: 'empresa', requested_seats: seats });
        if (error) return Response.json({ error: error.message }, { status: 409 });
        const contract = reservation.subscription as Contract;
        if (!reservation.created) {
          if (contract.status === 'pending' && contract.checkout_url) return Response.json({ url: checkoutURL(contract.checkout_url) });
          return Response.json({ error: contract.status === 'creating' ? 'Hay una creación pendiente de conciliar. Espera unos minutos y vuelve a intentarlo; si sigue, libera el intento pendiente en esta misma pantalla.' : 'Ya tienes una suscripción. Cancélala antes de contratar otra.' }, { status: 409 });
        }
        let remote: MPSubscription;
        try {
          remote = await mp<MPSubscription>('/preapproval', 'POST', {
            reason: `CHKDOOR · ${seats} colaboradores`,
            external_reference: contract.id, payer_email: payerEmail,
            auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: Number(contract.monthly_amount), currency_id: 'MXN' },
            back_url: `${origin.origin}/login?billing=return`, status: 'pending',
          });
        } catch (cause) {
          // Mercado Pago rechazó la creación: la reserva no debe quedar
          // atorada en 'creating' bloqueando el botón de contratar.
          await failCreatingReservation(ctx.supabaseAdmin, contract.id).catch(() => {});
          throw cause;
        }
        await storeSubscription(ctx.supabaseAdmin, contract, remote);
        return Response.json({ url: checkoutURL(remote.init_point) });
      }

      const { data: contracts, error } = await ctx.supabaseAdmin.from('billing_subscriptions').select('*').eq('organization_id', organizationId).eq('payment_method', 'mercadopago').order('created_at', { ascending: false }).limit(1);
      if (error) throw new Error('No se pudo consultar la contratación.');
      const contract = contracts?.[0] as Contract | undefined;
      if (!contract) return Response.json({ refreshed: true });
      if (action === 'cancel') {
        if (!contract.provider_id) {
          // Intento atorado en 'creating': si Mercado Pago no lo
          // conoce, se libera localmente; si sí existe, se cancela.
          const reconciled = await syncContract(ctx.supabaseAdmin, contract);
          if (!reconciled) return Response.json({ refreshed: true, message: 'El intento pendiente no se creó en Mercado Pago y quedó liberado. Ya puedes contratar de nuevo.' });
          contract.provider_id = reconciled.id;
        }
        const remote = await mp<MPSubscription>(`/preapproval/${encodeURIComponent(contract.provider_id)}`, 'PUT', { status: 'cancelled' });
        await storeSubscription(ctx.supabaseAdmin, contract, remote);
        return Response.json({ refreshed: true, message: 'Cancelación confirmada.' });
      }
      const synced = await syncContract(ctx.supabaseAdmin, contract);
      return Response.json({ refreshed: true, ...(synced ? {} : { message: 'El intento pendiente no se creó en Mercado Pago y quedó liberado. Ya puedes contratar de nuevo.' }) });
    } catch (error) {
      console.error('billing_action_failed', error instanceof Error ? error.message : 'unknown');
      const message = error instanceof Error ? error.message : 'No se pudo completar la solicitud.';
      const hideConfig = (message.startsWith('Falta configurar') && !message.startsWith('Falta configurar MERCADOPAGO_TEST_PAYER_EMAIL')) || message.startsWith('BILLING_APP_URL');
      return Response.json({ error: hideConfig ? 'El cobro aún no está disponible. Contacta a soporte.' : message }, { status: error instanceof MercadoPagoError ? 502 : 503 });
    }
  }),
};

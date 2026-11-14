import { withSupabase } from 'npm:@supabase/server@1';
import { syncContract, type Contract } from '../_shared/billing.ts';

export default {
  fetch: withSupabase({ auth: 'secret:*' }, async (_request, ctx) => {
    const { data, error } = await ctx.supabaseAdmin.from('billing_subscriptions').select('*')
      .eq('payment_method', 'mercadopago').in('status', ['creating', 'pending', 'authorized', 'paused']).limit(100);
    if (error) return Response.json({ error: 'No se pudieron consultar las suscripciones.' }, { status: 503 });
    let checked = 0;
    for (const contract of (data ?? []) as Contract[]) {
      try { await syncContract(ctx.supabaseAdmin, contract); checked++; }
      catch (cause) { console.error('billing_sync_failed', contract.id, cause instanceof Error ? cause.message : 'unknown'); }
    }
    return Response.json({ mode: 'mercadopago', checked, automaticCharges: true });
  }),
};

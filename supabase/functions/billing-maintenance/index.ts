import { withSupabase } from 'npm:@supabase/server@1';
import { syncContract } from '../_shared/billing.ts';
export default {
  fetch: withSupabase({ auth: 'secret' }, async (request, ctx) => {
    if (request.method !== 'POST') return Response.json({ error: 'Método no permitido.' }, { status: 405 });
    // Rotate by last reconciliation instead of repeatedly taking the first page.
    const { data, error } = await ctx.supabaseAdmin.from('billing_subscriptions').select('*').order('last_checked_at', { ascending: true, nullsFirst: true }).limit(10);
    if (error) return Response.json({ error: 'No se pudo consultar la cola.' }, { status: 503 });
    let failed = 0;
    for (const contract of data ?? []) {
      try { await syncContract(ctx.supabaseAdmin, contract); }
      catch { failed++; }
      const { error: updateError } = await ctx.supabaseAdmin.from('billing_subscriptions').update({ last_checked_at: new Date().toISOString() }).eq('id', contract.id);
      if (updateError) failed++;
    }
    return Response.json({ checked: data?.length ?? 0, failed }, { status: failed ? 503 : 200 });
  }),
};

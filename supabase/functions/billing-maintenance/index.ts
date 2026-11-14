import { withSupabase } from 'npm:@supabase/server@1';
export default {
  fetch: withSupabase({ auth: 'secret' }, async () => Response.json({
    disabled: true, note: 'Los pagos se verifican manualmente por SPEI. La conciliación automática está desactivada.',
  })),
};

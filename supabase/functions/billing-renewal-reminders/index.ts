import { withSupabase } from 'npm:@supabase/server@1';

export default {
  fetch: withSupabase({ auth: 'secret' }, async (request) => {
    if (request.method !== 'POST') return Response.json({ error: 'Método no permitido.' }, { status: 405 });
    return Response.json({ mode: 'mercadopago_recurring', sent: 0, automaticRenewalReminders: true });
  }),
};

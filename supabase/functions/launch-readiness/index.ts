import { withSupabase } from 'npm:@supabase/server@1';
export default {
  fetch: withSupabase({ auth: 'secret:*' }, async (request, ctx) => {
    if (request.method !== 'POST') return Response.json({ error: 'Método no permitido.' }, { status: 405 });
    const present = (name: string) => Boolean(Deno.env.get(name)?.trim());
    const billing = {
      mode: 'mercadopago_recurring',
      accessTokenConfigured: present('MERCADOPAGO_ACCESS_TOKEN'),
      webhookSecretConfigured: present('MERCADOPAGO_WEBHOOK_SECRET'),
      appUrlConfigured: present('BILLING_APP_URL'),
      automaticCharges: true,
    };
    const renewalReminders = { enabled: false, sent: 0, note: 'No hay una función activa de recordatorios; Mercado Pago procesa los cobros recurrentes.' };
    const whatsapp = Object.fromEntries(['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_VERIFY_TOKEN', 'META_APP_SECRET', 'WHATSAPP_WELCOME_TEMPLATE', 'WHATSAPP_INCIDENT_TEMPLATE'].map(name => [name, present(name)]));
    let sender: { phone?: string; name?: string; accessible: boolean; errorCode?: number } = { accessible: false };
    let challengeVerified = false;
    try {
      if (whatsapp.WHATSAPP_ACCESS_TOKEN && whatsapp.WHATSAPP_PHONE_NUMBER_ID) {
        const version = Deno.env.get('WHATSAPP_GRAPH_API_VERSION')?.trim() || 'v27.0';
        const response = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')!.trim())}?fields=id,display_phone_number,verified_name`, {
          headers: { Authorization: `Bearer ${Deno.env.get('WHATSAPP_ACCESS_TOKEN')!.trim()}` }, signal: AbortSignal.timeout(10000),
        });
        const data = await response.json();
        sender = response.ok ? { accessible: true, phone: data.display_phone_number, name: data.verified_name } : { accessible: false, errorCode: data.error?.code };
      }
      const challenge = crypto.randomUUID();
      const url = new URL(`${Deno.env.get('SUPABASE_URL')}/functions/v1/whatsapp-webhook`);
      url.searchParams.set('hub.mode', 'subscribe'); url.searchParams.set('hub.verify_token', Deno.env.get('WHATSAPP_VERIFY_TOKEN') ?? ''); url.searchParams.set('hub.challenge', challenge);
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      challengeVerified = response.ok && await response.text() === challenge;
    } catch { /* Report failed checks without disclosing provider credentials. */ }
    const { data: scheduler, error: schedulerError } = await ctx.supabaseAdmin.rpc('attendance_scheduler_health');
    const { data: lastTest } = await ctx.supabaseAdmin.from('whatsapp_outbound_messages').select('message_id,status,errors,accepted_at,status_at').eq('action', 'launch_test').order('accepted_at', { ascending: false }).limit(1);
    return Response.json({ billing, renewalReminders, whatsapp, sender, challengeVerified, scheduler: schedulerError ? { error: true } : scheduler, lastTest: lastTest?.[0] ?? null, note: 'Consulta sin cargos ni mensajes. No acredita pagos reales, renovación ni entrega en Meta.' });
  }),
};

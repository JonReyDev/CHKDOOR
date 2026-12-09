import { withSupabase } from 'npm:@supabase/server@1';
import { buildAttendanceTemplate } from '../_shared/whatsapp-template.ts';
import { isValidMexicanPhone, normalizePhoneNumber } from '../../../src/lib/utils.ts';
export default {
  fetch: withSupabase({ auth: 'secret:*' }, async (request, ctx) => {
    if (request.method !== 'POST') return Response.json({ error: 'Método no permitido.' }, { status: 405 });
    let input;
    try { input = await request.json(); } catch { return Response.json({ error: 'JSON inválido.' }, { status: 400 }); }
    if (typeof input.recipient !== 'string' || !isValidMexicanPhone(input.recipient)) return Response.json({ error: 'Indica un receptor de prueba válido.' }, { status: 400 });
    const recipientKey = normalizePhoneNumber(input.recipient);
    const { data: optOut, error: optOutError } = await ctx.supabaseAdmin.from('whatsapp_phone_opt_outs')
      .select('phone_key').eq('phone_key', recipientKey).maybeSingle();
    if (optOutError) return Response.json({ error: 'No se pudo verificar si el número solicitó dejar de recibir mensajes.' }, { status: 503 });
    if (optOut) return Response.json({ error: 'Este número solicitó dejar de recibir mensajes de WhatsApp.' }, { status: 403 });
    const { data: consentedEmployee, error: consentError } = await ctx.supabaseAdmin.from('employees')
      .select('id').eq('phone_key', recipientKey).eq('active', true).not('whatsapp_opt_in_at', 'is', null).limit(1).maybeSingle();
    if (consentError) return Response.json({ error: 'No se pudo verificar el consentimiento del número de prueba.' }, { status: 503 });
    if (!consentedEmployee) return Response.json({ error: 'Registra primero el consentimiento del número de prueba en el expediente de un empleado activo.' }, { status: 403 });
    const prepared = buildAttendanceTemplate('welcome', { name: 'Prueba CHKDOOR', phone: input.recipient }, 'America/Mexico_City');
    if (prepared instanceof Response) return prepared;
    const { token, phoneNumberId, graphVersion, recipient, template } = prepared;
    if (typeof input.expectedSender !== 'string' || !isValidMexicanPhone(input.expectedSender)) return Response.json({ error: 'Indica el remitente esperado.' }, { status: 400 });
    try {
      const response = await fetch(`https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
      const sender = await response.json();
      if (!response.ok || normalizePhoneNumber(sender.display_phone_number ?? '') !== normalizePhoneNumber(input.expectedSender)) return Response.json({ error: 'El remitente configurado no coincide. No se envió la prueba.' }, { status: 409 });
    } catch { return Response.json({ error: 'No se pudo verificar el remitente. No se envió la prueba.' }, { status: 503 }); }
    // No employee, company, clock entry or attendance incident is created.
    // Never retry this POST automatically after an ambiguous transport result.
    try {
      const response = await fetch(`https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: recipient, type: 'template', template }), signal: AbortSignal.timeout(20000),
      });
      const payload = await response.json();
      if (!response.ok) return Response.json({ accepted: false, code: payload.error?.code, subcode: payload.error?.error_subcode, details: payload.error?.error_data?.details }, { status: 502 });
      const messageId = payload.messages?.[0]?.id;
      if (typeof messageId !== 'string') return Response.json({ accepted: false, error: 'Resultado ambiguo; no repetir automáticamente.' }, { status: 502 });
      const { error } = await ctx.supabaseAdmin.from('whatsapp_outbound_messages').upsert({ message_id: messageId, recipient, action: 'launch_test', accepted_at: new Date().toISOString() }, { onConflict: 'message_id' });
      return Response.json({ accepted: true, messageId, trackingSaved: !error, note: 'Meta aceptó la solicitud; consulta el webhook para acreditar entrega.' });
    } catch {
      return Response.json({ accepted: null, error: 'Resultado ambiguo; revisa Meta antes de repetir.' }, { status: 503 });
    }
  }),
};

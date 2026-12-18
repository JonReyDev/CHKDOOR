import { withSupabase } from "npm:@supabase/server@1";
import { normalizePhoneNumber } from "../../../src/lib/utils.ts";
import { parseAttendanceCommand } from "../_shared/attendance-command.ts";

import { checkConfirmation, commandHelp, formatWorkerEntry, formatWorkerRecords, type WorkerRecordEntry } from "../_shared/whatsapp-responses.ts";

interface MetaWebhookMessage {
  id?: unknown;
  from?: unknown;
  timestamp?: unknown;
  type?: unknown;
  text?: { body?: unknown };
  button?: { text?: unknown };
  interactive?: { button_reply?: { title?: unknown }; list_reply?: { title?: unknown } };
}

interface MetaWebhookValue {
  metadata?: { phone_number_id?: unknown };
  messages?: unknown;
  statuses?: unknown;
}

interface MetaWebhookPayload {
  entry?: Array<{ changes?: Array<{ value?: MetaWebhookValue }> }>;
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

function normalizePhone(raw: string) {
  return normalizePhoneNumber(raw);
}

function decodeHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

async function sendTextReply(to: string, body: string) {
  const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN")?.trim();
  const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")?.trim();
  if (!token || !phoneNumberId) {
    console.error("whatsapp_confirmation_failed", JSON.stringify({ reason: "missing_credentials", hasToken: Boolean(token), hasPhoneNumberId: Boolean(phoneNumberId) }));
    return { sent: false, error: "WhatsApp sending credentials are not configured.", kind: "configuration" };
  }

  const graphVersion = Deno.env.get("WHATSAPP_GRAPH_API_VERSION")?.trim() || "v27.0";

  try {
    const response = await fetch(`https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { preview_url: false, body },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const metaError = typeof payload === "object" && payload !== null && "error" in payload
        ? (payload as { error?: { message?: string; code?: number; error_subcode?: number; type?: string; fbtrace_id?: string; error_data?: { details?: string } } }).error
        : null;
      const error = {
        message: metaError?.message ?? `Meta rejected the confirmation (${response.status}).`,
        code: metaError?.code,
        subcode: metaError?.error_subcode,
        type: metaError?.type,
        traceId: metaError?.fbtrace_id,
        details: metaError?.error_data?.details,
      };
      console.error("whatsapp_confirmation_rejected", JSON.stringify({ ...error, httpStatus: response.status }));
      return { sent: false, kind: "meta", error: error.message, code: error.code, subcode: error.subcode, details: error.details };
    }
    const messageId = typeof payload === "object" && payload !== null && "messages" in payload
      ? (payload as { messages?: Array<{ id?: string }> }).messages?.[0]?.id
      : undefined;
    if (!messageId) return { sent: false, kind: "missing_message_id", error: "Meta no devolvió un identificador de mensaje." };
    console.info("whatsapp_confirmation_accepted", JSON.stringify({ messageId }));
    return { sent: true, messageId };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Confirmation send failed.";
    console.error("whatsapp_confirmation_failed", JSON.stringify({ reason: message }));
    return { sent: false, kind: "network", error: message };
  }
}

async function isValidMetaSignature(body: Uint8Array, header: string | null) {
  const appSecret = Deno.env.get("META_APP_SECRET");
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const signature = decodeHex(header.slice("sha256=".length));
  if (!signature) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, new Uint8Array(signature).buffer, new Uint8Array(body).buffer);
}

export default {
  fetch: withSupabase({ auth: "none" }, async (request, ctx) => {
    if (request.method === "GET") {
      const url = new URL(request.url);
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");
      const verifyToken = Deno.env.get("WHATSAPP_VERIFY_TOKEN");
      if (mode !== "subscribe" || !challenge) return json({ status: "ready" });
      if (!verifyToken) return new Response("Webhook verification is not configured", { status: 503 });
      return token === verifyToken ? new Response(challenge, { status: 200 }) : new Response("Forbidden", { status: 403 });
    }

    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, POST, OPTIONS" } });

    const appSecret = Deno.env.get("META_APP_SECRET");
    if (!appSecret) return json({ error: "Meta webhook signature verification is not configured." }, 503);
    const body = new Uint8Array(await request.arrayBuffer());
    if (!await isValidMetaSignature(body, request.headers.get("x-hub-signature-256"))) {
      return json({ error: "Invalid Meta webhook signature." }, 401);
    }
    const expectedPhoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")?.trim();
    if (!expectedPhoneNumberId) return json({ error: "The configured WhatsApp sender is missing." }, 503);

    let payload: MetaWebhookPayload;
    try {
      payload = JSON.parse(new TextDecoder().decode(body)) as MetaWebhookPayload;
    } catch {
      return json({ error: "Invalid JSON." }, 400);
    }

    const messages: MetaWebhookMessage[] = [];
    let statusEvents = 0;
    let persistenceFailed = false;
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (value?.metadata?.phone_number_id !== expectedPhoneNumberId) {
          console.warn("whatsapp_webhook_unexpected_phone_number_id");
          continue;
        }
        if (Array.isArray(value?.messages)) messages.push(...value.messages as MetaWebhookMessage[]);
        if (Array.isArray(value?.statuses)) {
          statusEvents += value.statuses.length;
          for (const status of value.statuses as Array<{ id?: unknown; status?: unknown; errors?: unknown; timestamp?: unknown }>) {
            const state = typeof status.status === "string" ? status.status : "unknown";
            if (!["sent", "delivered", "read", "failed"].includes(state)) continue;
            const seconds = typeof status.timestamp === 'string' && /^\d+$/.test(status.timestamp) ? Number(status.timestamp) : NaN;
            const providerTime = Number.isFinite(seconds) && seconds >= 0 && seconds <= 8640000000000 ? new Date(seconds * 1000).toISOString() : null;
            if (typeof status.id === "string" && status.id) {
              const { error } = await ctx.supabaseAdmin.from("whatsapp_outbound_messages").upsert({
                message_id: status.id,
                status: state,
                errors: status.errors ?? null,
                status_at: providerTime ?? new Date().toISOString(),
                provider_status_at: providerTime,
              }, { onConflict: "message_id" });
              if (error) {
                persistenceFailed = true;
                console.error("whatsapp_delivery_status_persist_failed", JSON.stringify({ messageId: status.id, status: state, error: error.message }));
              }
            }
            if (state === "failed") {
              console.error("whatsapp_confirmation_delivery_failed", JSON.stringify({ messageId: status.id, errors: status.errors }));
            } else if (status.id) {
              console.info("whatsapp_message_delivery_status", JSON.stringify({ messageId: status.id, status: state }));
            }
          }
        }
      }
    }

    async function reply(
      to: string,
      employee: { id: string; phone: string; organization_id: string; whatsapp_opt_in_at?: string | null },
      action: string,
      body: string,
      providerMessageId: string,
    ) {
      if (!employee.whatsapp_opt_in_at) {
        return { sent: false, kind: "consent_required", error: "No hay consentimiento de WhatsApp registrado." };
      }
      const { data: optOut, error: optOutError } = await ctx.supabaseAdmin.from("whatsapp_phone_opt_outs")
        .select("phone_key").eq("phone_key", normalizePhone(employee.phone)).maybeSingle();
      if (optOutError) {
        console.error("whatsapp_consent_status_check_failed", JSON.stringify({ action }));
        return { sent: false, kind: "consent_check_failed", error: "No se pudo verificar el consentimiento." };
      }
      if (optOut) {
        return { sent: false, kind: "opted_out", error: "El teléfono solicitó dejar de recibir mensajes." };
      }
      const result = await sendTextReply(to, body);
      if (!result.sent) {
        try {
          const { error } = await ctx.supabaseAdmin.from("whatsapp_reply_failures").insert({
            organization_id: employee.organization_id, employee_id: employee.id,
            provider_message_id: providerMessageId, action, error_kind: result.kind ?? "unknown",
            error_code: result.code ?? null, error_subcode: result.subcode ?? null,
          }).select("id").single();
          if (error) throw error;
        } catch { console.error("whatsapp_failure_tracking_failed"); }
      }
      if (result.sent && result.messageId) {
        try {
          const { error } = await ctx.supabaseAdmin.from("whatsapp_outbound_messages").upsert({
            message_id: result.messageId, organization_id: employee.organization_id,
            employee_id: employee.id, recipient: normalizePhone(to), action,
            accepted_at: new Date().toISOString(),
          }, { onConflict: "message_id" });
          if (error) throw error;
        } catch {
          console.error("whatsapp_reply_tracking_failed", JSON.stringify({ messageId: result.messageId, action }));
          return { ...result, trackingError: "No se pudo guardar el seguimiento de entrega." };
        }
      }
      return result;
    }

    const results: Array<{ phone: string; status: string; employee?: string; type?: "in" | "out" | "break_start" | "break_end"; entry_id?: string; reason?: string; error?: string; confirmation?: { sent: boolean; error?: string; code?: number } }> = [];
    for (const message of messages) {
      if (typeof message.from !== "string" || !message.from.trim()) continue;
      const phone = normalizePhone(message.from);
      const rawBody = message.text?.body ?? message.button?.text ?? message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title;
      const text = typeof rawBody === "string" ? rawBody.trim() : "";
      const messageSeconds = typeof message.timestamp === "string" ? Number(message.timestamp) : Number.NaN;
      if (!Number.isFinite(messageSeconds) || typeof message.id !== "string" || !message.id || !Number.isFinite(new Date(messageSeconds * 1000).getTime())) {
        results.push({ phone, status: "error", reason: "missing_provider_id_or_timestamp" }); continue;
      }
      // A previously answered ambiguity/renewal prompt must never turn into a
      // retroactive check-in when company membership or billing later changes.
      const { data: handled, error: handledError } = await ctx.supabaseAdmin.from("whatsapp_help_receipts").select("provider_message_id").eq("provider_message_id", message.id).maybeSingle();
      if (handledError) { results.push({ phone, status: "error", reason: "receipt_lookup_failed" }); continue; }
      if (handled) { results.push({ phone, status: "duplicate", reason: "message_already_handled" }); continue; }
      if (/^(?:BAJA|STOP|UNSUBSCRIBE|CANCELAR MENSAJES|DETENER|SALIR)(?:\s+#[a-f0-9]{8})?[.!¡?¿]*$/i.test(text)) {
        const { data: optOutResult, error: optOutRecordError } = await ctx.supabaseAdmin.rpc("record_whatsapp_phone_opt_out", {
          sender_phone: phone,
          provider_event: message.id,
          event_at: new Date(messageSeconds * 1000).toISOString(),
        });
        if (optOutRecordError) {
          results.push({ phone, status: "error", reason: "opt_out_record_failed" });
          continue;
        }
        if (optOutResult?.status === "duplicate") {
          results.push({ phone, status: "duplicate", reason: "opt_out_already_recorded" });
          continue;
        }
        const confirmation = await sendTextReply(phone, "Registramos tu baja. No recibirás más mensajes de este negocio por WhatsApp. Puedes seguir enviando tus movimientos de asistencia; para ayuda humana, contacta al administrador de tu empresa.");
        if (confirmation.sent && confirmation.messageId) {
          const { error } = await ctx.supabaseAdmin.from("whatsapp_outbound_messages").upsert({
            message_id: confirmation.messageId,
            recipient: phone,
            action: "opt_out_confirmation",
            accepted_at: new Date().toISOString(),
          }, { onConflict: "message_id" });
          if (error) console.error("whatsapp_opt_out_confirmation_tracking_failed");
        }
        results.push({ phone, status: "opted_out", confirmation });
        continue;
      }
      const companyMatch = text.match(/^(.*?)\s+#([a-f0-9]{8})[.!¡?¿]*$/i);
      const companyCode = companyMatch?.[2].toUpperCase() ?? null;
      const commandText = companyMatch ? companyMatch[1].trim() : text;
      let employee: { id: string; name: string; phone: string; organization_id: string; active: boolean; whatsapp_opt_in_at?: string | null; whatsapp_opt_in_source?: string | null } | null = null;
      let employeeError: { code?: string; message?: string } | null = null;
      if (!companyCode) {
        const lookup = await ctx.supabaseAdmin.from("employees")
          .select("id,name,phone,organization_id,active,whatsapp_opt_in_at,whatsapp_opt_in_source").eq("phone_key", phone).maybeSingle();
        employee = lookup.data; employeeError = lookup.error;
      }
      if (companyCode || employeeError?.code === "PGRST116") {
        const { data: resolved, error: resolveError } = await ctx.supabaseAdmin.rpc("resolve_whatsapp_employee", { phone_input: phone, company_code: companyCode });
        employeeError = resolveError;
        if (!resolveError && resolved?.status === "choose_company") {
          const { data: employeeWithoutConsent, error: consentError } = await ctx.supabaseAdmin.from("employees")
            .select("id").eq("phone_key", phone).eq("active", true).is("whatsapp_opt_in_at", null).limit(1).maybeSingle();
          const { data: optOut, error: optOutError } = await ctx.supabaseAdmin.from("whatsapp_phone_opt_outs")
            .select("phone_key").eq("phone_key", phone).maybeSingle();
          if (consentError || optOutError) {
            results.push({ phone, status: "error", reason: "consent_check_failed" });
            continue;
          }
          const { error: claimError } = await ctx.supabaseAdmin.from("whatsapp_help_receipts").insert({ provider_message_id: message.id, organization_id: null, employee_id: null }).select("provider_message_id").single();
          if (claimError?.code === "23505") { results.push({ phone, status: "duplicate", reason: "company_prompt_already_attempted" }); continue; }
          if (claimError) { results.push({ phone, status: "error", reason: "company_prompt_claim_failed" }); continue; }
          if (employeeWithoutConsent || optOut) {
            results.push({ phone, status: "ignored", reason: optOut ? "employee_opted_out" : "consent_required" });
            continue;
          }
          const choices = resolved.choices as Array<{ name: string; code: string }>;
          const list = choices.map(choice => `${choice.name}: #${choice.code}`).join("\n");
          const instructions = `Tu teléfono está registrado en varias empresas o el código no corresponde a una relación activa. Indica la empresa en cada movimiento o solicitud, por ejemplo ENTRADA #${choices[0]?.code ?? "CODIGO"}. También puedes usar SALIDA, PAUSA, PAUSA LIBRE, REANUDAR, VACACIONES, MIS REGISTROS, ACLARAR o CORREGIR con el mismo código.\n${list}${resolved.total > choices.length ? "\nConsulta otros códigos con el administrador de tu empresa." : ""}`;
          const confirmation = await sendTextReply(message.from, instructions);
          if (confirmation.sent && confirmation.messageId) {
            const { error } = await ctx.supabaseAdmin.from("whatsapp_outbound_messages").upsert({ message_id: confirmation.messageId, recipient: phone, action: "company_selection", accepted_at: new Date().toISOString() }, { onConflict: "message_id" });
            if (error) console.error("whatsapp_company_prompt_tracking_failed");
          }
          results.push({ phone, status: confirmation.sent ? "company_required" : "company_prompt_failed", reason: "choose_company", confirmation });
          continue;
        }
        if (!resolveError) employee = resolved?.status === "found" ? resolved.employee : null;
      }

      if (employeeError) {
        results.push({ phone, status: "error", reason: "employee_lookup_failed" });
        continue;
      }
      if (!employee) {
        results.push({ phone, status: "ignored", reason: "employee_not_found" });
        continue;
      }
      if (!employee.organization_id) { results.push({ phone, status: "ignored", reason: "company_not_assigned" }); continue; }
      if (!employee.active) {
        results.push({ phone, status: "ignored", employee: employee.name, reason: "employee_inactive" });
        continue;
      }


      const explicitVacation = /^(?:solicitar\s+)?vacaciones\b/i.test(commandText);
      const explicitRecords = /^(?:mis registros|consultar(?: mis)? registros|mi jornada|corregir|correcci[oó]n|aclarar|aclaraci[oó]n)\b/i.test(commandText);
      if (explicitRecords || (!explicitVacation && !parseAttendanceCommand(commandText))) {
        const { data: recordResult, error: recordError } = await ctx.supabaseAdmin.rpc("whatsapp_worker_records", {
          target_employee: employee.id, sender_phone: phone, provider_event: message.id,
          event_at: new Date(messageSeconds * 1000).toISOString(), message_body: commandText,
        });
        if (recordError || !recordResult) { results.push({ phone, status: "error", reason: "worker_records_failed" }); continue; }
        if (["duplicate", "stale"].includes(recordResult.status)) { results.push({ phone, status: "duplicate", reason: "worker_records_already_handled" }); continue; }
        if (recordResult.status !== "unhandled") {
          const suffix = companyCode ? ` #${companyCode}` : "";
          const zone = recordResult.time_zone ?? "America/Mexico_City";
          const entries = (recordResult.entries ?? []) as WorkerRecordEntry[];
          const entryLine = recordResult.entry ? formatWorkerEntry(recordResult.entry as WorkerRecordEntry, zone) : "";
          const messages: Record<string, string> = {
            records: `${employee.name}, estos son tus registros${recordResult.date ? ` del ${recordResult.date}` : " de los últimos 15 días"}:\n${formatWorkerRecords(entries, zone)}\nPara pedir una aclaración envía ACLARAR${suffix}; para una corrección, CORREGIR${suffix}. Tienes 15 días desde cada marcación.`,
            ask_entry: `¿De cuál registro pides ${recordResult.kind === "clarification" ? "aclaración" : "corrección"}? Responde solo el número:\n${formatWorkerRecords(entries, zone, true)}\nPara salir envía CANCELAR${suffix}.`,
            ask_change: `Registro elegido: ${entryLine}. ¿Cómo debe quedar? Responde con la fecha y hora correctas, por ejemplo 16/12/2026 08:05, o SALIDA 16/12/2026 17:30 si también cambia el movimiento. Si el registro no debió existir, responde ANULAR. Para salir envía CANCELAR${suffix}.`,
            ask_reason: `Cuéntanos el motivo de tu ${recordResult.kind === "clarification" ? "aclaración" : "corrección"} en un mensaje. Quedará pendiente de revisión del administrador; tu registro original no se borra. Para salir envía CANCELAR${suffix}.`,
            submitted: `${employee.name}, recibimos tu solicitud de ${recordResult.kind === "clarification" ? "aclaración" : "corrección"} del registro ${entryLine}. Quedó pendiente de revisión del administrador de tu empresa; todavía no está aprobada y tu registro original se conserva.`,
            invalid: `No entendí esa respuesta. Revisa el formato pedido en el mensaje anterior o envía CANCELAR${suffix} para salir y CORREGIR${suffix} para empezar de nuevo.`,
            expired_window: "Ese registro ya no se puede aclarar o corregir por este medio: el plazo es de 15 días desde la marcación, o el registro ya fue corregido. Contacta al administrador de tu empresa.",
            no_entries: "No tienes registros de los últimos 15 días para aclarar o corregir. Envía MIS REGISTROS para consultar tus marcaciones.",
            cancelled: "Se canceló la captura en curso. Las solicitudes ya enviadas no cambian; contacta al administrador si necesitas retirarlas.",
            unavailable: "No se puede consultar ni solicitar por WhatsApp en este momento. Contacta al administrador de tu empresa para revisar tu acceso.",
          };
          const body = messages[recordResult.status];
          if (!body) { results.push({ phone, status: "error", reason: "unexpected_worker_records_result" }); continue; }
          const confirmation = await reply(message.from, employee, "worker_records", body, message.id);
          const replySuppressed = ["consent_required", "opted_out"].includes(confirmation.kind ?? "");
          results.push({ phone, employee: employee.name, status: confirmation.sent ? "worker_records_received" : replySuppressed ? "worker_records_received_without_reply" : "worker_records_confirmation_failed", reason: replySuppressed ? confirmation.kind : recordResult.status, confirmation });
          continue;
        }
      }

      const vacationRelated = /^(?:(?:solicitar\s+)?vacaciones\b|cancelar[.!?]*$|[0-9]{1,4}[-/])/i.test(commandText);
      if (vacationRelated) {
        const { data: requestResult, error: requestError } = await ctx.supabaseAdmin.rpc("whatsapp_vacation_request", {
          target_employee: employee.id, sender_phone: phone, provider_event: message.id,
          event_at: new Date(messageSeconds * 1000).toISOString(), message_body: commandText,
        });
        if (requestError || !requestResult) { results.push({ phone, status: "error", reason: "vacation_request_failed" }); continue; }
        if (["duplicate", "stale"].includes(requestResult.status)) { results.push({ phone, status: "duplicate", reason: "vacation_already_handled" }); continue; }
        if (requestResult.status !== "unhandled") {
          const suffix = companyCode ? ` #${companyCode}` : "";
          const companyHint = companyCode ? ` Agrega #${companyCode} también a tus respuestas con fechas.` : "";
          const messages: Record<string, string> = {
            ask_start: `¿Qué fecha inician tus vacaciones? Responde DD/MM/AAAA. Después te pediré la fecha de término.${companyHint} Para salir de esta captura envía CANCELAR${suffix}.`,
            ask_end: `Inicio solicitado: ${requestResult.starts_on}. ¿Qué fecha terminan? Responde DD/MM/AAAA.${companyHint}`,
            submitted: `${employee.name}, recibimos tu solicitud de vacaciones del ${requestResult.starts_on} al ${requestResult.ends_on}. Quedó pendiente de autorización del administrador de tu empresa; todavía no está aprobada.`,
            invalid_dates: `Revisa las fechas: usa DD/MM/AAAA, con término igual o posterior al inicio y un periodo máximo de 366 días. Puedes reiniciar con VACACIONES${suffix} o enviar VACACIONES DD/MM/AAAA AL DD/MM/AAAA${suffix}, sustituyendo las fechas.`,
            conflict: "Ya existe una incidencia de vacaciones en alguna de esas fechas. No creé otra solicitud. Consulta al administrador de tu empresa.",
            cancelled: "Se canceló la captura en curso. Las solicitudes ya enviadas no cambian; contacta al administrador si necesitas retirarlas.",
            unavailable: "No se puede recibir esta solicitud por WhatsApp en este momento. Contacta al administrador de tu empresa para revisar tu acceso y registrar las vacaciones.",
          };
          const body = messages[requestResult.status];
          if (!body) { results.push({ phone, status: "error", reason: "unexpected_vacation_result" }); continue; }
          const confirmation = await reply(message.from, employee, "vacation_request", body, message.id);
          const replySuppressed = ["consent_required", "opted_out"].includes(confirmation.kind ?? "");
          results.push({ phone, employee: employee.name, status: confirmation.sent ? "vacation_request_received" : replySuppressed ? "vacation_request_received_without_reply" : "vacation_confirmation_failed", reason: replySuppressed ? confirmation.kind : requestResult.status, confirmation });
          continue;
        }
      }
      const parsed = parseAttendanceCommand(commandText);
      if (!parsed) {
        if (!text) { results.push({ phone, status: "ignored", reason: "unsupported_message" }); continue; }
        const { error: claimError } = await ctx.supabaseAdmin.from("whatsapp_help_receipts").insert({
          provider_message_id: message.id, organization_id: employee.organization_id, employee_id: employee.id,
        }).select("provider_message_id").single();
        if (claimError?.code === "23505") { results.push({ phone, status: "duplicate", reason: "help_already_attempted" }); continue; }
        if (claimError) { results.push({ phone, status: "error", reason: "help_claim_failed" }); continue; }
        const confirmation = await reply(message.from, employee, "help", companyCode ? `${commandHelp}\nAgrega #${companyCode} a cada movimiento para esta empresa.` : commandHelp, message.id);
        results.push({ phone, status: confirmation.sent ? "help_sent" : "help_failed", reason: "unknown_command", confirmation });
        continue;
      }
      const { type } = parsed;

      const timestamp = new Date(messageSeconds * 1000).toISOString();
      const { data: duplicate, error: duplicateError } = await ctx.supabaseAdmin.from("clock_entries").select("id").eq("provider_message_id", message.id).maybeSingle();
      if (duplicateError) { results.push({phone,status:"error",error:duplicateError.message}); continue; }
      if (duplicate) {
        results.push({ phone, status: "duplicate", employee: employee.name, type, entry_id: duplicate.id });
        continue;
      }
      const { data: entry, error: insertError } = await ctx.supabaseAdmin.from("clock_entries").insert({
        organization_id: employee.organization_id,
        employee_id: employee.id,
        type,
        source: "whatsapp",
        raw_message: text,
        provider_message_id: message.id,
        break_paid: parsed.breakPaid,
        timestamp,
      }).select("id").single();

      if (insertError?.code === "PBC01") {
        const { error: claimError } = await ctx.supabaseAdmin.from("whatsapp_help_receipts").insert({ provider_message_id: message.id, organization_id: employee.organization_id, employee_id: employee.id }).select("provider_message_id").single();
        if (claimError && claimError.code !== "23505") { results.push({ phone, status: "error", reason: "subscription_notice_claim_failed" }); continue; }
        const confirmation = claimError ? undefined : await reply(message.from, employee, "help", "Tu empresa necesita renovar su suscripción para registrar nuevas entradas. Contacta a tu administrador. Las salidas de jornadas abiertas siguen disponibles.", message.id);
        results.push({ phone, status: "ignored", reason: "subscription_required", confirmation });
        continue;
      }
      if (insertError?.code === "23505") { results.push({ phone, employee: employee.name, status: "duplicate", type }); continue; }
      if (insertError || !entry) results.push({ phone, employee: employee.name, status: "error", error: insertError?.message ?? "entry_insert_failed" });
      else {
        const { data: organization } = await ctx.supabaseAdmin.from("organizations").select("name,time_zone")
          .eq("id", employee.organization_id).maybeSingle();
        const confirmation = await reply(message.from, employee, type,
          `${checkConfirmation(employee.name, type, timestamp, organization?.time_zone ?? "America/Mexico_City")}${organization?.name ? `\nEmpresa: ${organization.name}` : ""}`, message.id);
        const replySuppressed = ["consent_required", "opted_out"].includes(confirmation.kind ?? "");
        results.push({
          phone,
          employee: employee.name,
          status: confirmation.sent ? "recorded" : replySuppressed ? "recorded_without_whatsapp_reply" : "recorded_confirmation_failed",
          reason: replySuppressed ? confirmation.kind : undefined,
          type,
          entry_id: entry.id,
          confirmation,
        });
      }
    }

    return json({ status: "processed", messages: results, statusEvents }, persistenceFailed || results.some((r) => r.status === "error") ? 503 : 200);
  }),
};

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { isValidMexicanPhone, normalizePhoneNumber } from "../../../src/lib/utils.ts";

const json = (body: unknown, status = 200) => Response.json(body, { status });
const normalizePhone = normalizePhoneNumber;

export function buildAttendanceTemplate(
  action: "welcome" | "incident" | "check_in_reminder", employee: { name: string; phone: string }, timeZone: string,
  incident: { incident_type: string; scheduled_at: string } | null = null,
) {
    const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN")?.trim();
    const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")?.trim();
    const templateName = action === "welcome"
      ? Deno.env.get("WHATSAPP_WELCOME_TEMPLATE") ?? "chkdoor_bienvenida"
      : Deno.env.get("WHATSAPP_INCIDENT_TEMPLATE") ?? "chkdoor_incidencia";
    const language = action === "welcome"
      ? Deno.env.get("WHATSAPP_WELCOME_TEMPLATE_LANGUAGE") ?? Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") ?? "es_MX"
      : Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") ?? "es_MX";
    const graphVersion = Deno.env.get("WHATSAPP_GRAPH_API_VERSION")?.trim() || "v27.0";

    if (!token || !phoneNumberId) {
      return json({ error: "WhatsApp aún no está conectado. Configura WHATSAPP_ACCESS_TOKEN y WHATSAPP_PHONE_NUMBER_ID en Supabase." }, 503);
    }

    const recipient = normalizePhone(employee.phone);
    if (recipient.length < 8 || recipient.length > 15) return json({ error: "El teléfono del empleado no tiene un formato válido." }, 400);

    const incidentLabels: Record<string, string> = {
      late_arrival: "Retardo",
      missing_check_in: "Entrada omitida",
      missing_check_out: "Salida omitida",
    };
    const parameters = action === "welcome"
      ? [{ type: "text", text: employee.name }]
      : action === "check_in_reminder"
        ? [
            { type: "text", text: employee.name },
            { type: "text", text: "Entrada omitida" },
            { type: "text", text: new Date(incident!.scheduled_at).toLocaleString("es-MX", { timeZone, dateStyle: "short", timeStyle: "short" }) },
          ]
      : [
          { type: "text", text: employee.name },
          { type: "text", text: incidentLabels[incident!.incident_type] ?? "Incidencia de asistencia" },
          { type: "text", text: new Date(incident!.scheduled_at).toLocaleString("es-MX", { timeZone, dateStyle: "short", timeStyle: "short" }) },
        ];

    // Named templates require the exact approved variable names; positional
    // templates must omit parameter_name entirely.
    const parameterNames = Deno.env.get(action === "welcome"
      ? "WHATSAPP_WELCOME_TEMPLATE_PARAMETER_NAMES"
      : "WHATSAPP_INCIDENT_TEMPLATE_PARAMETER_NAMES");
    let bodyParameters: Array<{ type: string; text: string; parameter_name?: string }> = parameters;
    const welcomeHeaderName = action === "welcome"
      ? Deno.env.get("WHATSAPP_WELCOME_TEMPLATE_HEADER_PARAMETER_NAME")?.trim()
      : undefined;
    // An explicitly empty body list supports header-only welcome templates.
    if (action === "welcome" && parameterNames === "" && welcomeHeaderName) bodyParameters = [];
    else if (templateName !== "hello_world" && parameterNames !== undefined) {
      const names = parameterNames.split(",").map((name) => name.trim());
      if (names.length !== parameters.length || names.some((name) => !/^[a-z_]+$/.test(name)) || new Set(names).size !== names.length) {
        return json({ error: "La configuración de variables de la plantilla no coincide con los parámetros del mensaje. Usa los nombres exactos de Meta, separados por comas." }, 503);
      }
      bodyParameters = parameters.map((parameter, index) => ({ ...parameter, parameter_name: names[index] }));
    }

    const components: Array<{ type: string; parameters: typeof bodyParameters }> = [];
    if (templateName !== "hello_world") {
      if (welcomeHeaderName !== undefined) {
        if (!/^[a-z_]+$/.test(welcomeHeaderName)) {
          return json({ error: "El nombre de la variable del encabezado debe coincidir con Meta, sin llaves." }, 503);
        }
        components.push({ type: "header", parameters: [
          { type: "text", text: employee.name, parameter_name: welcomeHeaderName },
        ] });
      }
      if (bodyParameters.length) components.push({ type: "body", parameters: bodyParameters });
    }

    return { token, phoneNumberId, graphVersion, recipient, template: {
          name: templateName,
          language: { code: language },
          ...(templateName === "hello_world" ? {} : { components }),
        } };
}

export async function sendAttendanceMessage(
  ctx: { supabase: SupabaseClient; supabaseAdmin: SupabaseClient },
  input: { organizationId: string; employeeId?: unknown; incidentId?: unknown; scheduledAt?: string },
  action: "welcome" | "incident" | "check_in_reminder",
): Promise<Response> {
    if (action === "incident") {
      const { data: access, error: accessError } = await ctx.supabaseAdmin.rpc("billing_entitlement", { target_org: input.organizationId });
      if (accessError) return json({ error: "No se pudo verificar el paquete." }, 503);
      if (!access?.premium) return json({ error: "Los avisos de incidencias requieren Empresa vigente." }, 403);
    }
    const { data: organization } = await ctx.supabase.from("organizations")
      .select("time_zone").eq("id", input.organizationId).maybeSingle();
    const timeZone = organization?.time_zone ?? "America/Mexico_City";

    let employee: { id: string; name: string; phone: string; active: boolean; whatsapp_opt_in_at?: string | null } | null = null;
    let incident: { incident_type: string; incident_date: string; scheduled_at: string; status: string } | null = null;
    if (action === "welcome" || action === "check_in_reminder") {
        const { data, error } = await ctx.supabase.from("employees")
          .select("id, name, phone, active, whatsapp_opt_in_at, whatsapp_opt_in_source").eq("id", input.employeeId).eq("organization_id", input.organizationId).single();
      if (error || !data) return json({ error: "No se encontró el empleado en esta empresa." }, 404);
      employee = data;
      if (action === "check_in_reminder") {
        if (!input.scheduledAt || !Number.isFinite(Date.parse(input.scheduledAt))) return json({ error: "No se encontró el horario de entrada." }, 400);
        incident = { incident_type: "", incident_date: "", scheduled_at: input.scheduledAt, status: "open" };
      }
    } else {
      const { data, error } = await ctx.supabase.from("attendance_incidents")
        .select("incident_type, incident_date, scheduled_at, status, employee:employees(id,name,phone,active,whatsapp_opt_in_at,whatsapp_opt_in_source)")
        .eq("id", input.incidentId).eq("organization_id", input.organizationId).single();
      if (error || !data) return json({ error: "No se encontró la incidencia en esta empresa." }, 404);
      const linkedEmployee = Array.isArray(data.employee) ? data.employee[0] : data.employee;
      if (!linkedEmployee) return json({ error: "La incidencia no tiene un empleado asociado." }, 404);
      employee = linkedEmployee;
      incident = data;
      if (incident.status !== "open") return json({ error: "Solo se notifican incidencias pendientes." }, 400);
    }
    if (!employee.active) return json({ error: "El empleado está inactivo." }, 400);
    if (!isValidMexicanPhone(employee.phone)) return json({ error: "El número de WhatsApp del empleado no es válido para México." }, 400);
    if (!employee.whatsapp_opt_in_at) return json({ error: "No hay consentimiento de WhatsApp registrado para este empleado." }, 403);
    const { data: optOut, error: optOutError } = await ctx.supabaseAdmin.from("whatsapp_phone_opt_outs")
      .select("phone_key").eq("phone_key", normalizePhone(employee.phone)).maybeSingle();
    if (optOutError) return json({ error: "No se pudo verificar si el empleado solicitó dejar de recibir mensajes." }, 503);
    if (optOut) return json({ error: "Este teléfono solicitó dejar de recibir mensajes de WhatsApp." }, 403);

    const prepared = buildAttendanceTemplate(action, employee, timeZone, incident);
    if (prepared instanceof Response) return prepared;
    const { token, phoneNumberId, graphVersion, recipient, template } = prepared;

    const metaResponse = await fetch(`https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipient,
        type: "template",
        template,
      }),
      signal: AbortSignal.timeout(20000),
    });

    const payload = await metaResponse.json().catch(() => ({}));
    if (!metaResponse.ok) {
      const metaError = typeof payload === "object" && payload !== null && "error" in payload
        ? (payload as { error?: { message?: string; type?: string; code?: number; error_subcode?: number; fbtrace_id?: string; error_data?: { details?: string } } }).error
        : null;
      const diagnostics = [
        metaError?.code !== undefined ? `código ${metaError.code}` : null,
        metaError?.error_subcode !== undefined ? `subcódigo ${metaError.error_subcode}` : null,
        metaError?.type ? `tipo ${metaError.type}` : null,
        metaError?.fbtrace_id ? `referencia ${metaError.fbtrace_id}` : null,
        metaError?.error_data?.details ? `detalle: ${metaError.error_data.details}` : null,
      ].filter(Boolean).join(", ");
      return json({
        error: metaError?.message ? `Meta rechazó el envío: ${metaError.message}${diagnostics ? ` (${diagnostics})` : ""}` : "Meta no pudo enviar el mensaje.",
        meta: { code: metaError?.code, subcode: metaError?.error_subcode, type: metaError?.type, traceId: metaError?.fbtrace_id, details: metaError?.error_data?.details },
      }, 502);
    }

    const messageId = typeof payload === "object" && payload !== null && "messages" in payload
      ? (payload as { messages?: Array<{ id?: string }> }).messages?.[0]?.id
      : undefined;

    let trackingError: string | undefined;
    if (messageId) {
      const { error: persistError } = await ctx.supabaseAdmin.from("whatsapp_outbound_messages").upsert({
        message_id: messageId,
        organization_id: input.organizationId,
        employee_id: employee.id,
        recipient,
        action,
        accepted_at: new Date().toISOString(),
      }, { onConflict: "message_id" });
      if (persistError) {
        console.error("whatsapp_delivery_tracking_failed", JSON.stringify({ messageId, error: persistError.message }));
        trackingError = "No se pudo guardar el estado de entrega.";
      }
    } else return json({ sent: false, error: "Meta no devolvió un identificador para confirmar el envío." }, 502);

    return json({ sent: true, messageId, recipient, action, trackingError });
}

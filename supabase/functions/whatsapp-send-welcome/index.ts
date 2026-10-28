import { withSupabase } from "npm:@supabase/server@1";
import { isValidMexicanPhone, normalizePhoneNumber } from "../../../src/lib/utils.ts";

type Input = { pin?: unknown; action?: unknown; employeeId?: unknown; incidentId?: unknown; organizationId?: unknown };

function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

function normalizePhone(phone: string) {
  return normalizePhoneNumber(phone);
}

export default {
  fetch: withSupabase({ auth: "user" }, async (request, ctx) => {
    if (request.method !== "POST") return json({ error: "Método no permitido." }, 405);

    let input: Input;
    try {
      input = await request.json() as Input;
    } catch {
      return json({ error: "Solicitud inválida." }, 400);
    }

    const action = input.action === "register" ? "register" : input.action === "diagnose" ? "diagnose" : input.action === "incident" ? "incident" : "welcome";
    if (typeof input.organizationId !== "string" || (action === "welcome" ? typeof input.employeeId !== "string" : action === "incident" && typeof input.incidentId !== "string")) {
      return json({ error: "Faltan los datos de la empresa o del registro." }, 400);
    }

    const { data: membership, error: membershipError } = await ctx.supabase
      .from("organization_members")
      .select("role")
      .eq("organization_id", input.organizationId)
      .eq("user_id", ctx.userClaims.id)
      .maybeSingle();

    if (membershipError) return json({ error: "No se pudo validar el acceso a la empresa." }, 500);
    if (!membership || !["owner", "admin"].includes(membership.role)) {
      return json({ error: "Solo un administrador puede enviar esta bienvenida." }, 403);
    }

    if (action === "register") {
      if (membership.role !== "owner") return json({ error: "Solo el propietario puede registrar el número." }, 403);
      if (typeof input.pin !== "string" || !/^\d{6}$/.test(input.pin)) return json({ error: "Introduce un PIN de seis dígitos." }, 400);
      const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN")?.trim();
      const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")?.trim();
      if (!token || !phoneId) return json({ error: "Falta configurar la conexión de WhatsApp." }, 503);
      const version = Deno.env.get("WHATSAPP_GRAPH_API_VERSION") ?? "v23.0";
      try {
        const response = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(phoneId)}/register`, {
          method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ messaging_product: "whatsapp", pin: input.pin }), signal: AbortSignal.timeout(20000),
        });
        const payload = await response.json();
        if (!response.ok || payload.success !== true) return json({ registered: false,
          message: "Meta no confirmó el registro. Revisa el PIN y la configuración del número antes de volver a intentarlo.",
          code: payload.error?.code, subcode: payload.error?.error_subcode, traceId: payload.error?.fbtrace_id,
        });
        return json({ registered: true, message: "Meta confirmó el registro del número en Cloud API." });
      } catch {
        return json({ registered: false, message: "No se pudo confirmar el resultado. Comprueba el estado del número en Meta antes de volver a intentar el registro." });
      }
    }

    if (action === "diagnose") {
      const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN")?.trim();
      const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")?.trim();
      if (!token || !phoneId) return json({ connected: false, message: "Falta WHATSAPP_ACCESS_TOKEN o WHATSAPP_PHONE_NUMBER_ID en Supabase." });
      if (/^[a-f0-9]{32}$/i.test(token)) return json({ connected: false, message: "WHATSAPP_ACCESS_TOKEN parece contener una clave de aplicación. Debe contener el token de acceso de Meta." });
      const version = Deno.env.get("WHATSAPP_GRAPH_API_VERSION") ?? "v23.0";
      try {
        const response = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(phoneId)}?fields=id,display_phone_number,verified_name`, {
          headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000),
        });
        const payload = await response.json();
        const error = payload?.error;
        if (!response.ok) return json({ connected: false, code: error?.code, subcode: error?.error_subcode, traceId: error?.fbtrace_id,
          message: error?.code === 190
            ? `Meta no acepta el token guardado en WHATSAPP_ACCESS_TOKEN.${error?.error_subcode === 463 ? " El token caducó." : " Puede haber caducado, sido revocado o ser incorrecto."} META_APP_SECRET no sustituye este token.`
            : error?.code === 100
            ? `Meta no pudo consultar el Phone Number ID ${phoneId}. En Meta > WhatsApp > Configuración de la API, copia el identificador del número remitente en WHATSAPP_PHONE_NUMBER_ID (no el teléfono ni el ID de la cuenta WABA). El token debe tener whatsapp_business_management y acceso a la cuenta propietaria de ese número.`
            : "Meta no permite consultar el número con la configuración actual. Revisa el identificador y los permisos del token.",
        });
        return json({ connected: true, phone: payload.display_phone_number, name: payload.verified_name,
          message: "Token aceptado y número accesible. Esta consulta no envía mensajes ni confirma el registro del número o la aprobación de la plantilla." });
      } catch {
        return json({ connected: false, message: "No se pudo completar la consulta a Meta. Intenta de nuevo." });
      }
    }

    const { data: organization } = await ctx.supabase.from("organizations")
      .select("time_zone").eq("id", input.organizationId).maybeSingle();
    const timeZone = organization?.time_zone ?? "America/Mexico_City";

    let employee: { id: string; name: string; phone: string; active: boolean } | null = null;
    let incident: { incident_type: string; incident_date: string; scheduled_at: string; status: string } | null = null;
    if (action === "welcome") {
      const { data, error } = await ctx.supabase.from("employees")
        .select("id, name, phone, active").eq("id", input.employeeId).eq("organization_id", input.organizationId).single();
      if (error || !data) return json({ error: "No se encontró el empleado en esta empresa." }, 404);
      employee = data;
    } else {
      const { data, error } = await ctx.supabase.from("attendance_incidents")
        .select("incident_type, incident_date, scheduled_at, status, employee:employees(id,name,phone,active)")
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

    const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN")?.trim();
    const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")?.trim();
    const templateName = action === "welcome"
      ? Deno.env.get("WHATSAPP_WELCOME_TEMPLATE") ?? "chkdoor_bienvenida"
      : Deno.env.get("WHATSAPP_INCIDENT_TEMPLATE") ?? "chkdoor_incidencia";
    const language = action === "welcome"
      ? Deno.env.get("WHATSAPP_WELCOME_TEMPLATE_LANGUAGE") ?? Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") ?? "es_MX"
      : Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") ?? "es_MX";
    const graphVersion = Deno.env.get("WHATSAPP_GRAPH_API_VERSION") ?? "v23.0";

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
      : [
          { type: "text", text: employee.name },
          { type: "text", text: incidentLabels[incident!.incident_type] ?? "Incidencia de asistencia" },
          { type: "text", text: new Date(incident!.scheduled_at).toLocaleString("es-MX", { timeZone, dateStyle: "short", timeStyle: "short" }) },
        ];

    const metaResponse = await fetch(`https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipient,
        type: "template",
        template: {
          name: templateName,
          language: { code: language },
          ...(templateName === "hello_world" ? {} : { components: [{ type: "body", parameters }] }),
        },
      }),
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
    } else trackingError = "Meta no devolvió un identificador para confirmar la entrega.";

    return json({ sent: true, messageId, recipient, action, trackingError });
  }),
};

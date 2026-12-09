import { withSupabase } from "npm:@supabase/server@1";
import { sendAttendanceMessage } from "../_shared/whatsapp-template.ts";

type Input = { pin?: unknown; action?: unknown; employeeId?: unknown; incidentId?: unknown; organizationId?: unknown };

function json(body: unknown, status = 200) {
  return Response.json(body, { status });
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
    if (!ctx.userClaims) return json({ error: "Inicia sesión de nuevo." }, 401);

    if (action === "register") {
      const { data: isPlatformAdmin, error: authorizationError } = await ctx.supabase.rpc("is_platform_admin");
      if (authorizationError) return json({ error: "No se pudo validar el acceso de administrador de plataforma." }, 500);
      if (isPlatformAdmin !== true) return json({ error: "Solo el administrador de la plataforma puede registrar el número compartido." }, 403);
      if (typeof input.pin !== "string" || !/^\d{6}$/.test(input.pin)) return json({ error: "Introduce un PIN de seis dígitos." }, 400);
      const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN")?.trim();
      const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")?.trim();
      if (!token || !phoneId) return json({ error: "Falta configurar la conexión de WhatsApp." }, 503);
      const version = Deno.env.get("WHATSAPP_GRAPH_API_VERSION")?.trim() || "v27.0";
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

    if (action === "diagnose") {
      const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN")?.trim();
      const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")?.trim();
      if (!token || !phoneId) return json({ connected: false, message: "Falta WHATSAPP_ACCESS_TOKEN o WHATSAPP_PHONE_NUMBER_ID en Supabase." });
      if (/^[a-f0-9]{32}$/i.test(token)) return json({ connected: false, message: "WHATSAPP_ACCESS_TOKEN parece contener una clave de aplicación. Debe contener el token de acceso de Meta." });
      const version = Deno.env.get("WHATSAPP_GRAPH_API_VERSION")?.trim() || "v27.0";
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

    return sendAttendanceMessage(ctx, { ...input, organizationId: input.organizationId }, action);
  }),
};

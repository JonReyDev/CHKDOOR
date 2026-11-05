import { useCallback, useEffect, useState } from "react";
import { explainDeliveryFailure } from "@/lib/whatsapp-delivery";
import { supabase } from "@/lib/supabase";

type Failure = { id: string; action: string; error_kind: string; error_code: number | null; created_at: string };
function explain(failure: Failure) {
  if (failure.error_code === 131049 || failure.error_code === 131042) return explainDeliveryFailure([{ code: failure.error_code }]);
  if (failure.error_code === 131037) return "Meta exige aprobar el nombre visible del número remitente.";
  if (failure.error_code === 190) return "Meta rechazó el token de acceso. Revisa su vigencia y permisos en la configuración de Meta.";
  if (failure.error_kind === "configuration") return "Falta el token de acceso o el identificador del número en Supabase.";
  if (failure.error_kind === "network") return "No se pudo completar la conexión con Meta. El resultado del envío no está confirmado.";
  if (failure.error_kind === "missing_message_id") return "Meta no devolvió un identificador que confirme la aceptación del mensaje.";
  return "Meta rechazó la respuesta. Revisa el código de error en la configuración de WhatsApp.";
}
export default function WhatsAppDeliveryStatus({ organizationId }: { organizationId: string }) {
  const [rows, setRows] = useState<Failure[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [replies, deliveries] = await Promise.all([
        supabase.from("whatsapp_reply_failures").select("id,action,error_kind,error_code,created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(5),
        supabase.from("whatsapp_outbound_messages").select("message_id,action,errors,status_at").eq("organization_id", organizationId).eq("status", "failed").order("status_at", { ascending: false }).limit(5),
      ]);
      if (replies.error) throw replies.error;
      if (deliveries.error) throw deliveries.error;
      const failedDeliveries: Failure[] = (deliveries.data ?? []).map((row) => ({
        id: row.message_id, action: row.action ?? 'message', error_kind: 'delivery',
        error_code: Array.isArray(row.errors) && typeof row.errors[0]?.code === 'number' ? row.errors[0].code : null,
        created_at: row.status_at,
      }));
      setRows([...(replies.data ?? []), ...failedDeliveries].sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0,5));
    } catch { setError("No se pudo consultar el diagnóstico. Vuelve a intentar."); }
    finally { setLoading(false); }
  }, [organizationId]);
  useEffect(() => { void load(); }, [load]);
  return <section className="rounded-2xl border border-gray-200 bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold text-gray-900">Mensajes que no pudieron entregarse</h2><button type="button" onClick={() => void load()} disabled={loading} className="rounded-xl border px-3 py-2 text-sm text-teal-700 disabled:opacity-50">{loading ? "Consultando…" : "Actualizar diagnóstico"}</button></div>
    <p className="mt-2 text-sm text-gray-500">La checada puede estar guardada aunque WhatsApp no entregue su confirmación.</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {!loading && !error && rows.length === 0 && <p className="mt-3 text-sm text-gray-600">Aún no hay rechazos registrados por este diagnóstico. Esto no confirma la entrega de mensajes anteriores.</p>}
    <ul className="mt-3 space-y-3">{rows.map((row) => <li key={row.id} className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><strong>{({welcome:"Bienvenida",incident:"Aviso de incidencia",in:"Entrada",out:"Salida",help:"Ayuda",break_start:"Pausa",break_end:"Reanudación"} as Record<string,string>)[row.action] ?? row.action}{row.error_code ? ` · Código ${row.error_code}` : ""}</strong><p className="mt-1">{explain(row)}</p><time className="mt-1 block text-xs" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString("es-MX", { timeZone: "America/Mexico_City" })} · Ciudad de México</time></li>)}</ul>
  </section>;
}

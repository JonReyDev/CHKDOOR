import { useEffect, useState } from "react";
import { Check, History, X } from "lucide-react";
import AnimatedModal from "@/components/AnimatedModal";
import { supabase, type ClockEntry } from "@/lib/supabase";
import { allRows } from "@/lib/query";

const movementLabels: Record<ClockEntry["type"], string> = {
  in: "Entrada",
  out: "Salida",
  break_start: "Inicio de pausa",
  break_end: "Fin de pausa",
};

function formatDateTime(value: string, timeZone: string) {
  return new Date(value).toLocaleString("es-MX", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });
}

export default function JourneyHistory({
  employeeId,
  employeeName,
  timeZone,
  onClose,
}: {
  employeeId: string;
  employeeName: string;
  timeZone: string;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<ClockEntry[]>([]);
  const [actors, setActors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const entries = await allRows<ClockEntry>((a, b) =>
          supabase.from("clock_entries").select("*").eq("employee_id", employeeId)
            .order("created_at", { ascending: false }).order("id").range(a, b));
        if (cancelled) return;
        setRows(entries);
        const ids = entries.map((entry) => entry.id);
        if (!ids.length) {
          setActors({});
          return;
        }
        const audit = await allRows<{ entity_id: string; actor_name: string }>((a, b) =>
          supabase.from("journey_audit").select("entity_id,actor_name")
            .eq("entity", "clock_entries").in("entity_id", ids).order("id").range(a, b));
        if (!cancelled) setActors(Object.fromEntries(audit.map((entry) => [entry.entity_id, entry.actor_name])));
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "No se pudo cargar el historial.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [employeeId]);

  return (
    <AnimatedModal open onClose={onClose} label="Historial de asistencia">
      <section aria-labelledby="history-title" className="flex max-h-[85dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-teal-50 text-teal-700"><History className="h-5 w-5" /></span>
            <div className="min-w-0">
              <h2 id="history-title" className="text-lg font-bold text-slate-900 sm:text-xl">Historial de asistencia</h2>
              <p className="truncate text-sm text-slate-500">{employeeName} · {rows.length} movimiento(s)</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar historial" className="shrink-0 rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-7 sm:py-5">
          {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          {loading ? <p role="status" className="py-12 text-center text-sm text-slate-500">Cargando historial…</p>
            : rows.length === 0 ? <p className="py-12 text-center text-sm text-slate-500">Esta persona aún no tiene movimientos registrados.</p>
              : <ul className="space-y-3">{rows.map((entry) => {
                const isVoid = entry.correction_action === "void";
                const isCorrection = Boolean(entry.correction_of_entry_id);
                const title = isVoid ? "Anulación" : isCorrection ? "Corrección" : "Registro original";
                const actor = actors[entry.id] || entry.recorded_by || (entry.source === "whatsapp" ? "WhatsApp verificado" : "Autor no documentado");
                return <li key={entry.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{title} · {movementLabels[entry.type]}</p>
                      <p className="mt-1 text-sm text-slate-600">{formatDateTime(entry.timestamp, timeZone)}</p>
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${isVoid ? "bg-rose-50 text-rose-700" : isCorrection ? "bg-teal-50 text-teal-700" : "bg-slate-100 text-slate-600"}`}>
                      {isCorrection && !isVoid && <Check className="h-3.5 w-3.5" />}{title}
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-slate-500">Capturado {formatDateTime(entry.created_at, timeZone)} · {actor}</p>
                  {entry.correction_note && <p className="mt-2 text-sm text-slate-700"><span className="font-medium">Motivo:</span> {entry.correction_note}</p>}
                  {(entry.id || entry.correction_of_entry_id) && <details className="mt-3 border-t border-slate-100 pt-2">
                    <summary className="cursor-pointer text-xs font-medium text-teal-700">Detalles técnicos</summary>
                    <code className="mt-2 block break-all text-xs text-slate-500">ID: {entry.id}{entry.correction_of_entry_id ? ` · Corrige: ${entry.correction_of_entry_id}` : ""}</code>
                  </details>}
                </li>;
              })}</ul>}
          <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Las correcciones conservan el movimiento original. Los autores de registros antiguos pueden no estar disponibles.</p>
        </div>
      </section>
    </AnimatedModal>
  );
}

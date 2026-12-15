import AnimatedModal from "@/components/AnimatedModal";
import { useCallback, useEffect, useMemo, useState } from "react";
import { allRows } from "@/lib/query";
import { Check, X as CloseIcon, ShieldCheck, Plus, X, Send } from "lucide-react";
import { getFunctionErrorMessage, supabase, type AttendanceIncident, type Employee } from "@/lib/supabase";
import { INCIDENT_CATALOG, INCIDENT_CATALOG_BY_CODE, type CatalogIncidentCode } from "@/lib/incident-catalog";

type WorkCenter = { id: string; name: string; active: boolean };

const labels: Record<AttendanceIncident["incident_type"], string> = {
  late_arrival: "Retardo",
  missing_check_in: "Falta",
  missing_check_out: "Salida omitida",
  vacation: "Vacaciones",
  permission: "Permiso",
  early_departure: "Salida anticipada",
  forgotten_record: "Olvido de registro",
  sick_leave: "Incapacidad",
  other: "Otro",
  ...Object.fromEntries(INCIDENT_CATALOG.map(({ code, description }) => [code, `${code} · ${description}`])),
};

function partsInZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function dateInZone(date: Date, timeZone: string) {
  const parts = partsInZone(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function zonedDateTime(date: string, time: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.slice(0, 5).split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let instant = target;
  for (let pass = 0; pass < 3; pass += 1) {
    const parts = partsInZone(new Date(instant), timeZone);
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    instant += target - represented;
  }
  return new Date(instant);
}

function addDays(date: string, count: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

function dateLabel(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("es-MX", {
    timeZone: "UTC", weekday: "short", day: "2-digit", month: "short", year: "numeric",
  });
}

function formatAtZone(timestamp: string, timeZone: string) {
  return new Date(timestamp).toLocaleString("es-MX", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone,
  });
}

export default function IncidentsView({ organizationId, timeZone }: { organizationId: string; timeZone: string }) {
  const [incidents, setIncidents] = useState<AttendanceIncident[]>([]);
  const [activeEmployees, setActiveEmployees] = useState<Pick<Employee, "id" | "name" | "active">[]>([]);
  const [workCenters, setWorkCenters] = useState<WorkCenter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasSchedule, setHasSchedule] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"pending" | "approved" | "rejected" | "all">("all");
  const [saving, setSaving] = useState(false);
  const [notificationSending, setNotificationSending] = useState<string | null>(null);
  const [notificationFeedback, setNotificationFeedback] = useState<{ incidentId: string; message: string; success: boolean } | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [centerAssignmentIncident, setCenterAssignmentIncident] = useState<AttendanceIncident | null>(null);
  const [centerAssignmentId, setCenterAssignmentId] = useState("");
  const [centerAssignmentReason, setCenterAssignmentReason] = useState("");
  const [manualEmployeeId, setManualEmployeeId] = useState("");
  const [manualType, setManualType] = useState<AttendanceIncident["incident_type"]>("missing_check_in");
  const [manualDate, setManualDate] = useState("");
  const [manualEndDate, setManualEndDate] = useState("");
  const [manualQuantity, setManualQuantity] = useState("1");
  const usesDateRange = ["vacation", "permission", "sick_leave", "TRAB", "PCS", "PSS", "ATRB", "ATRY", "ENFG", "INC", "MAT", "VAC", "FINJ", "CAST", "L140", "DFT"].includes(manualType);
  const rangeDays = manualDate && manualEndDate && manualEndDate >= manualDate
    ? Math.round((Date.parse(`${manualEndDate}T12:00:00Z`) - Date.parse(`${manualDate}T12:00:00Z`)) / 86_400_000) + 1 : 0;
  const [manualNote, setManualNote] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    const [people, scheduleRows, rows, centers] = await Promise.all([
      allRows<Pick<Employee, "id" | "name" | "active">>((a,b) => supabase.from("employees").select("id,name,active").eq("organization_id", organizationId).eq("active", true).order("id").range(a,b)),
      allRows<{ id: string }>((a,b) => supabase.from("work_schedules").select("id").eq("organization_id", organizationId).eq("active", true).order("id").range(a,b)),
      allRows<AttendanceIncident>((a,b) => supabase.from("attendance_incidents").select("*, employee:employees(id,name,phone)").eq("organization_id", organizationId).order("incident_date", { ascending: false }).order("id").range(a,b)),
      allRows<WorkCenter>((a,b) => supabase.from("work_centers").select("id,name,active").eq("organization_id", organizationId).order("name").range(a,b)),
    ]);
    setActiveEmployees(people);
    setHasSchedule(scheduleRows.length > 0);
    setIncidents(rows);
    setWorkCenters(centers);
    setLoading(false);
  }, [organizationId]);

  useEffect(() => {
    void refresh().catch((e: Error)=>{setError(e.message);setLoading(false);});
    const timer = window.setInterval(() => { void refresh().catch((e: Error)=>setError(e.message)); }, 60_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const openCount = incidents.filter((incident) => incident.status === "open").length;
  const workCenterNames = useMemo(() => new Map(workCenters.map((center) => [center.id, center.name])), [workCenters]);
  const centerAssignmentReviewIncidents = incidents.filter((incident) =>
    !incident.work_center_id || !workCenterNames.has(incident.work_center_id));
  const visible = useMemo(() => incidents.filter((incident) => {
    const rejected = incident.resolution_note?.startsWith("Rechazada:") ?? false;
    if (statusFilter === "pending") return incident.status === "open";
    if (statusFilter === "rejected") return rejected;
    if (statusFilter === "approved") return incident.status !== "open" && !rejected;
    return true;
  }), [incidents, statusFilter]);

  async function saveManualIncident(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!manualEmployeeId || !manualDate || !manualNote.trim()) {
      setError("Selecciona empleado, fecha y agrega una descripción.");
      return;
    }
    const catalogEntry = INCIDENT_CATALOG_BY_CODE[manualType as CatalogIncidentCode];
    const quantity = catalogEntry?.unit === "Horas" ? Number(manualQuantity) : 1;
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setError("La cantidad debe ser mayor que cero.");
      return;
    }
    const endDate = usesDateRange ? manualEndDate : manualDate;
    if (!endDate || endDate < manualDate) {
      setError("La fecha de término debe ser igual o posterior a la fecha de inicio.");
      return;
    }
    const count = Math.round((Date.parse(`${endDate}T12:00:00Z`) - Date.parse(`${manualDate}T12:00:00Z`)) / 86_400_000) + 1;
    if (!Number.isFinite(count) || count < 1 || count > 366) {
      setError("El periodo debe incluir entre 1 y 366 días.");
      return;
    }
    setSaving(true); setError("");
    const now = new Date().toISOString();
    const rows = Array.from({ length: count }, (_, index) => {
      const day = addDays(manualDate, index);
      return {
        organization_id: organizationId, employee_id: manualEmployeeId, incident_date: day, quantity,
        incident_type: manualType, source: "manual" as const, scheduled_at: zonedDateTime(day, "12:00", timeZone).toISOString(),
        detected_at: now, related_entry_id: null, status: "open" as const,
        resolution_note: usesDateRange ? `Periodo: ${manualDate} al ${endDate}. ${manualNote.trim()}` : manualNote.trim(),
        resolved_by: null, resolved_at: null,
      };
    });
    const { data: existing, error: lookupError } = await supabase.from("attendance_incidents").select("id")
      .eq("organization_id", organizationId).eq("employee_id", manualEmployeeId)
      .gte("incident_date", manualDate).lte("incident_date", endDate).eq("incident_type", manualType).limit(1);
    if (lookupError) { setError(lookupError.message); setSaving(false); return; }
    if (existing?.length) {
      setError("Ya existe una incidencia de este tipo en una de las fechas. Revisa el periodo para evitar duplicados.");
      setSaving(false);
      return;
    }
    const saveResult = await supabase.from("attendance_incidents").insert(rows);
    const saveError = saveResult.error;
    if (saveError) setError(saveError.message);
    else {
      setShowManual(false); setManualNote(""); setManualDate("");
      await refresh();
    }
    setSaving(false);
  }

  async function reviewIncident(incident: AttendanceIncident, decision: "approved" | "rejected") {
    setSaving(true); setError("");
    if (incident.source === "whatsapp" && incident.request_message_id) {
      const { error: reviewError } = await supabase.rpc("review_whatsapp_vacation_request", { request_id: incident.request_message_id, decision });
      if (reviewError) setError(reviewError.message);
      await refresh().catch((cause: Error) => setError(cause.message));
      setSaving(false);
      return;
    }
    const { data: userData } = await supabase.auth.getUser();
    const isAbsence = incident.incident_type === "missing_check_in";
    const status = decision === "approved"
      ? (isAbsence ? "resolved" : "excused")
      : (isAbsence ? "excused" : "resolved");
    const note = incident.resolution_note ?? "";
    const { error: updateError } = await supabase.from("attendance_incidents").update({
      status, resolution_note: decision === "rejected" ? `Rechazada: ${note}` : note,
      resolved_by: userData.user?.id ?? null, resolved_at: new Date().toISOString(),
    }).eq("id", incident.id).eq("organization_id", organizationId).eq("status", "open");
    if (updateError) setError(updateError.message);
    else {
      if (decision === "approved" && (incident.incident_type === "vacation" || incident.incident_type === "permission" || incident.incident_type === "sick_leave")) {
        const { error: coveredError } = await supabase.from("attendance_incidents").update({
          status: "excused", resolution_note: `Cubierta por ${incident.incident_type === "vacation" ? "vacaciones" : incident.incident_type === "sick_leave" ? "incapacidad" : "permiso"} aprobado.`,
          resolved_by: userData.user?.id ?? null, resolved_at: new Date().toISOString(),
        }).eq("organization_id", organizationId).eq("employee_id", incident.employee_id)
          .eq("incident_date", incident.incident_date).eq("incident_type", "missing_check_in").eq("status", "open");
        if (coveredError) setError(coveredError.message);
      }
      await refresh();
    }
    setSaving(false);
  }

  function openCenterAssignment(incident: AttendanceIncident) {
    setCenterAssignmentIncident(incident);
    const activeCenters = workCenters.filter((center) => center.active);
    setCenterAssignmentId(incident.work_center_id ?? (activeCenters.length === 1 ? activeCenters[0].id : ""));
    setCenterAssignmentReason("");
    setError("");
  }

  async function saveHistoricalCenterAssignment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!centerAssignmentIncident || !centerAssignmentId || centerAssignmentReason.trim().length < 5) {
      setError("Selecciona un centro y escribe un motivo de al menos 5 caracteres.");
      return;
    }
    if (centerAssignmentIncident.work_center_id === centerAssignmentId) {
      setError("Selecciona un centro distinto para registrar una corrección.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const update = supabase.from("attendance_incidents")
        .update({
          work_center_id: centerAssignmentId,
          work_center_assignment_reason: centerAssignmentReason.trim(),
        })
        .eq("id", centerAssignmentIncident.id)
        .eq("organization_id", organizationId);
      const scopedUpdate = centerAssignmentIncident.work_center_id
        ? update.eq("work_center_id", centerAssignmentIncident.work_center_id)
        : update.is("work_center_id", null);
      const { data, error: updateError } = await scopedUpdate.select("id").maybeSingle();
      if (updateError) throw new Error(updateError.message);
      if (!data) throw new Error("La incidencia cambió mientras la revisabas. Actualiza la lista e inténtalo de nuevo.");

      setCenterAssignmentIncident(null);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo asignar el centro histórico.");
    } finally {
      setSaving(false);
    }
  }

  async function retryIncidentNotification(incident: AttendanceIncident) {
    if (incident.status !== "open" || notificationSending) return;
    setNotificationSending(incident.id);
    setNotificationFeedback(null);
    try {
      const { data, error: sendError } = await supabase.functions.invoke("whatsapp-send-welcome", {
        body: { action: "incident", incidentId: incident.id, organizationId },
      });
      const success = !sendError && data?.sent === true;
      const message = sendError
        ? await getFunctionErrorMessage(sendError)
        : success
          ? `Meta aceptó el aviso para ${incident.employee?.name ?? "el empleado"}.`
          : data?.error ?? "Meta no confirmó el envío.";
      setNotificationFeedback({ incidentId: incident.id, message, success });
    } catch {
      setNotificationFeedback({ incidentId: incident.id, message: "No se pudo confirmar el envío. Revisa el estado antes de volver a intentar.", success: false });
    } finally {
      setNotificationSending(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Control</p><h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-900">Incidencias</h1><p className="mt-2 max-w-3xl text-lg text-slate-500">Retardos detectados automáticamente, faltas, permisos, vacaciones e incapacidades con flujo de aprobación.</p></div>
        <button onClick={() => { setManualEmployeeId(""); setManualDate(dateInZone(new Date(), timeZone)); setManualEndDate(dateInZone(new Date(), timeZone)); setManualType("missing_check_in"); setManualQuantity("1"); setManualNote(""); setShowManual(true); }} className="inline-flex items-center gap-3 rounded-full bg-blue-700 px-8 py-4 text-base font-semibold tracking-wide text-white shadow-md hover:bg-blue-800"><Plus className="h-5 w-5" />Nueva incidencia</button>
      </header>
      <section className="rounded-2xl border border-teal-100 bg-teal-50 p-4 text-sm text-teal-900"><h2 className="font-semibold">Vacaciones solicitadas por WhatsApp</h2><p className="mt-2 leading-6">El trabajador envía <strong>VACACIONES</strong> y responde las fechas de inicio y término. Si está activo en varias empresas, agrega el código de empresa a cada mensaje. La solicitud queda pendiente; <strong>Aprobar periodo</strong> o <strong>Rechazar periodo</strong> revisan todas sus fechas juntas. Las faltas solo se justifican al aprobar.</p></section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-semibold text-slate-900">Catálogo de nómina</h2><p className="mt-1 text-sm leading-6 text-slate-600">Tipos seleccionables para capturar horas o días manualmente. Los porcentajes y la clasificación se conservan como referencia; CHKDor no calcula nómina ni determina obligaciones de IMSS.</p><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{INCIDENT_CATALOG.map((item) => <div key={item.code} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"><p className="text-sm font-semibold text-slate-800">{item.code} · {item.description}</p><p className="mt-1 text-xs text-slate-500">{item.unit} · IMSS: {item.imssType ?? "—"} · Sueldo: {item.salaryPercent}% · Descuenta séptimos: {item.deductsSeventhDay ? "Sí" : "No"}</p></div>)}</div></section>

      {!hasSchedule && !loading && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Configura primero la jornada en <strong>Horarios</strong>; sin horario y tolerancia no se generan incidencias.</div>}
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      {notificationFeedback && <div role={notificationFeedback.success ? "status" : "alert"} className={`rounded-xl border px-4 py-3 text-sm ${notificationFeedback.success ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{notificationFeedback.message}</div>}

      {centerAssignmentReviewIncidents.length > 0 && <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
        <h2 className="font-semibold">Centros de trabajo en incidencias históricas</h2>
        <p className="mt-1 text-sm leading-6">Asigna o corrige el centro con base en la información histórica de la empresa. Se guardarán el motivo, el usuario, la fecha y los valores anterior y nuevo en el historial.</p>
        {workCenters.length === 0 && <p className="mt-3 text-sm font-medium">Primero registra un centro de trabajo en Configuración.</p>}
        <div className="mt-3 max-h-80 divide-y divide-amber-200 overflow-y-auto">
          {centerAssignmentReviewIncidents.map((incident) => <div key={incident.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{incident.employee?.name ?? "Empleado"} · {dateLabel(incident.incident_date)}</p>
              <p className="mt-1 text-xs">{labels[incident.incident_type]} · {incident.status === "open" ? "Pendiente" : "Resuelta"}{incident.work_center_id ? ` · ${workCenterNames.get(incident.work_center_id) ?? "Centro asignado"}` : " · Sin centro"}</p>
              {incident.work_center_assignment_reason && <p className="mt-1 text-xs">Motivo registrado: {incident.work_center_assignment_reason}</p>}
            </div>
            {(!incident.work_center_id || workCenters.some((center) => center.id !== incident.work_center_id))
              ? <button type="button" onClick={() => openCenterAssignment(incident)} disabled={!workCenters.length || saving} className="rounded-full border border-amber-700 px-4 py-2 text-sm font-semibold text-amber-900 disabled:opacity-50">{incident.work_center_id ? "Corregir centro" : "Asignar centro"}</button>
              : <span className="rounded-full bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-900">Centro asignado y verificado</span>}
          </div>)}
        </div>
      </section>}

      <div className="inline-flex flex-wrap rounded-full bg-slate-100 p-1.5">
        {([ ["pending", `Pendientes${openCount ? ` (${openCount})` : ""}`], ["approved", "Aprobadas"], ["rejected", "Rechazadas"], ["all", "Todas"] ] as const).map(([key, label]) => <button key={key} onClick={() => setStatusFilter(key)} className={`rounded-full px-5 py-2.5 text-sm font-semibold uppercase tracking-wide transition ${statusFilter === key ? "bg-white text-slate-900 shadow" : "text-slate-500 hover:text-slate-800"}`}>{label}</button>)}
      </div>

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white">
        {loading ? <div className="flex h-48 items-center justify-center"><div className="h-9 w-9 animate-spin rounded-full border-b-2 border-blue-700" /></div> : visible.length === 0 ? <div className="px-5 py-14 text-center"><ShieldCheck className="mx-auto h-10 w-10 text-emerald-500" /><p className="mt-3 text-sm font-semibold text-slate-900">No hay incidencias en esta vista</p><p className="mt-1 text-xs text-slate-500">Las incidencias generadas y registradas aparecerán aquí.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[1150px] table-fixed text-left"><thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500"><tr><th className="w-[14%] px-4 py-4">Fecha</th><th className="w-[17%] px-4 py-4">Empleado</th><th className="w-[11%] px-4 py-4">Tipo</th><th className="w-[26%] px-4 py-4">Descripción</th><th className="w-[14%] px-4 py-4">Estado</th><th className="w-[18%] px-4 py-4 text-right">Acción</th></tr></thead><tbody className="divide-y divide-slate-100">{visible.map((incident) => {
          const rejected = incident.resolution_note?.startsWith("Rechazada:") ?? false;
          const pending = incident.status === "open";
          const stateLabel = pending ? "Pendiente" : rejected ? "Rechazada" : incident.incident_type === "late_arrival" ? "Retardo aceptado" : "Aprobada";
          const stateClass = pending ? "border-violet-200 bg-violet-50 text-violet-700" : rejected ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700";
          const description = incident.resolution_note?.replace(/^Rechazada:\s*/, "") || (incident.incident_type === "late_arrival" ? `Entrada esperada ${formatAtZone(incident.scheduled_at, timeZone)}` : incident.incident_type === "missing_check_out" ? `Salida esperada ${formatAtZone(incident.scheduled_at, timeZone)}` : "Sin descripción");
          const catalog = INCIDENT_CATALOG_BY_CODE[incident.incident_type as CatalogIncidentCode];
          return <tr key={incident.id} className="align-middle text-sm text-slate-700"><td className="whitespace-normal px-4 py-5 text-xs capitalize leading-5">{dateLabel(incident.incident_date)}</td><td className="break-words px-4 py-5 text-sm font-semibold leading-5 text-slate-900">{incident.employee?.name ?? "Empleado"}</td><td className="break-words px-4 py-5 text-sm">{labels[incident.incident_type]}{catalog && <span className="mt-1 block text-xs text-slate-500">{incident.quantity ?? 1} {catalog.unit.toLowerCase()}</span>}{incident.incident_type === "late_arrival" && <span className="ml-2 text-amber-500" aria-label="Retardo">⚡</span>}</td><td className="break-words px-4 py-5 text-sm leading-5">{description}{incident.source === "whatsapp" && <span className="mt-1 block text-xs font-medium text-teal-700">Solicitud de WhatsApp · revisión del periodo completo</span>}{!pending && incident.resolved_by && <span className="mt-1 block text-xs text-slate-400">Revisó: Supervisor</span>}</td><td className="px-4 py-5"><span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide ${stateClass}`}><span className="h-2 w-2 shrink-0 rounded-full bg-current" />{stateLabel}</span></td><td className="px-4 py-5 text-right">{pending ? <div className="flex flex-col items-end gap-2 text-xs">{incident.source !== "whatsapp" && <button type="button" onClick={() => void retryIncidentNotification(incident)} disabled={saving || notificationSending !== null} className="inline-flex items-center gap-2 text-right font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-50">{notificationSending === incident.id ? "Enviando…" : <><Send className="h-4 w-4 shrink-0" />Reintentar aviso</>}</button>}<button type="button" onClick={() => void reviewIncident(incident, "approved")} disabled={saving || notificationSending !== null} className="inline-flex items-center gap-2 font-semibold uppercase tracking-wide text-emerald-700 hover:text-emerald-900 disabled:opacity-50"><Check className="h-4 w-4 shrink-0" />{incident.source === "whatsapp" ? "Aprobar periodo" : incident.incident_type === "late_arrival" ? "Aceptar retardo" : "Aprobar"}</button><button type="button" onClick={() => void reviewIncident(incident, "rejected")} disabled={saving || notificationSending !== null} className="inline-flex items-center gap-2 font-semibold uppercase tracking-wide text-red-600 hover:text-red-800 disabled:opacity-50"><CloseIcon className="h-4 w-4 shrink-0" />{incident.source === "whatsapp" ? "Rechazar periodo" : "Rechazar"}</button></div> : <span className="text-slate-400">—</span>}</td></tr>;
        })}</tbody></table></div>}
      </section>

      <AnimatedModal open={showManual} onClose={() => setShowManual(false)} label="Registrar incidencia" dismissible={!saving}><section aria-labelledby="manual-incident-title" className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-slate-50 p-6 shadow-xl sm:p-8" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between"><div><h2 id="manual-incident-title" className="text-2xl font-semibold tracking-tight text-slate-900">Registrar incidencia</h2><p className="mt-2 text-slate-500">Quedará pendiente hasta que un supervisor la apruebe.</p></div><button type="button" onClick={() => setShowManual(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200" aria-label="Cerrar"><X className="h-5 w-5" /></button></div><form onSubmit={(event) => void saveManualIncident(event)} className="mt-7 space-y-5"><label className="block text-sm font-medium text-slate-700">Empleado<select required value={manualEmployeeId} onChange={(event) => setManualEmployeeId(event.target.value)} className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm"><option value="">Selecciona un empleado</option>{activeEmployees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select></label><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium text-slate-700">Tipo<select value={manualType} onChange={(event) => setManualType(event.target.value as AttendanceIncident["incident_type"])} className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm"><optgroup label="Asistencia">{(["late_arrival", "missing_check_in", "early_departure", "forgotten_record", "permission", "vacation", "sick_leave", "other"] as const).map((type) => <option key={type} value={type}>{labels[type]}</option>)}</optgroup><optgroup label="Catálogo de nómina">{INCIDENT_CATALOG.map(({ code, description }) => <option key={code} value={code}>{code} · {description}</option>)}</optgroup></select></label><label className="block text-sm font-medium text-slate-700">{usesDateRange ? "Fecha de inicio" : "Fecha"}<input required type="date" value={manualDate} onChange={(event) => { setManualDate(event.target.value); if (manualEndDate < event.target.value) setManualEndDate(event.target.value); }} className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm" /></label>{usesDateRange && <label className="block text-sm font-medium text-slate-700">Fecha de término<input required type="date" min={manualDate} value={manualEndDate} onChange={(event) => setManualEndDate(event.target.value)} className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm" /></label>}</div>{INCIDENT_CATALOG_BY_CODE[manualType as CatalogIncidentCode] && <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{INCIDENT_CATALOG_BY_CODE[manualType as CatalogIncidentCode].unit} · IMSS: {INCIDENT_CATALOG_BY_CODE[manualType as CatalogIncidentCode].imssType ?? "—"} · Sueldo: {INCIDENT_CATALOG_BY_CODE[manualType as CatalogIncidentCode].salaryPercent}% · Descuenta séptimos: {INCIDENT_CATALOG_BY_CODE[manualType as CatalogIncidentCode].deductsSeventhDay ? "Sí" : "No"}</p>}{INCIDENT_CATALOG_BY_CODE[manualType as CatalogIncidentCode]?.unit === "Horas" && <label className="block text-sm font-medium text-slate-700">Cantidad de horas<input required type="number" min="0.01" step="0.01" value={manualQuantity} onChange={(event) => setManualQuantity(event.target.value)} className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm" /></label>}{usesDateRange && <p className="text-sm text-slate-500">{rangeDays} día(s), incluyendo inicio y término. Se registrará una incidencia pendiente por cada día para su revisión y reporte.</p>}<label className="block text-sm font-medium text-slate-700">Descripción<textarea required minLength={3} maxLength={500} value={manualNote} onChange={(event) => setManualNote(event.target.value)} rows={3} placeholder="Detalle o justificación" className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm" /></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-3 pt-1"><button type="button" onClick={() => setShowManual(false)} className="rounded-full border-2 border-slate-300 bg-white px-7 py-3 text-sm font-semibold tracking-wide text-slate-700">Cancelar</button><button type="submit" disabled={saving || !activeEmployees.length || !manualEmployeeId || !manualDate || (usesDateRange && (!rangeDays || rangeDays > 366)) || manualNote.trim().length < 3} className="rounded-full bg-blue-700 px-8 py-3 text-sm font-semibold tracking-wide text-white shadow disabled:opacity-50">{saving ? "Guardando…" : "Guardar"}</button></div></form></section></AnimatedModal>

      <AnimatedModal open={!!centerAssignmentIncident} onClose={() => setCenterAssignmentIncident(null)} label="Asignar centro histórico" dismissible={!saving}>
        <section aria-labelledby="center-assignment-title" className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl bg-slate-50 p-6 shadow-xl sm:p-8" onClick={(event) => event.stopPropagation()}>
          <div className="flex items-start justify-between">
            <div>
              <h2 id="center-assignment-title" className="text-2xl font-semibold tracking-tight text-slate-900">Asignar centro histórico</h2>
              <p className="mt-2 text-sm text-slate-600">{centerAssignmentIncident?.employee?.name ?? "Empleado"} · {centerAssignmentIncident && dateLabel(centerAssignmentIncident.incident_date)} · {centerAssignmentIncident && labels[centerAssignmentIncident.incident_type]}</p>
            </div>
            <button type="button" onClick={() => setCenterAssignmentIncident(null)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200" aria-label="Cerrar"><X className="h-5 w-5" /></button>
          </div>
          <form onSubmit={(event) => void saveHistoricalCenterAssignment(event)} className="mt-7 space-y-5">
              <p className="text-sm leading-6 text-slate-600">{workCenters.filter((center) => center.active).length === 1
                ? `Solo hay un centro activo (${workCenters.find((center) => center.active)?.name}). Está preseleccionado; confirma que corresponde al sitio donde ocurrió la incidencia en esa fecha y registra el motivo.`
                : "Elige el centro según la evidencia disponible para esa fecha. Confirma dónde ocurrió la incidencia y registra el motivo."}</p>
            <label className="block text-sm font-medium text-slate-700">Centro de trabajo
              <select required value={centerAssignmentId} onChange={(event) => setCenterAssignmentId(event.target.value)} className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm">
                <option value="">Selecciona un centro</option>
                {workCenters.map((center) => <option key={center.id} value={center.id}>{center.name}{center.active ? "" : " · inactivo"}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">Motivo y fuente de verificación
              <textarea required minLength={5} maxLength={500} value={centerAssignmentReason} onChange={(event) => setCenterAssignmentReason(event.target.value)} rows={3} placeholder="Ej. Confirmado con el rol de turnos archivado del centro." className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm" />
            </label>
            <p className="text-xs leading-5 text-slate-500">La asignación y el motivo quedarán en el historial con el usuario, la fecha y los valores anterior y nuevo.</p>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-3 pt-1">
              <button type="button" onClick={() => setCenterAssignmentIncident(null)} className="rounded-full border-2 border-slate-300 bg-white px-7 py-3 text-sm font-semibold tracking-wide text-slate-700">Cancelar</button>
              <button type="submit" disabled={saving || !centerAssignmentId || centerAssignmentReason.trim().length < 5} className="rounded-full bg-blue-700 px-8 py-3 text-sm font-semibold tracking-wide text-white shadow disabled:opacity-50">{saving ? "Guardando…" : "Guardar centro"}</button>
            </div>
          </form>
        </section>
      </AnimatedModal>

    </div>
  );
}

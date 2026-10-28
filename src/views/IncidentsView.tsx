import AnimatedModal from "@/components/AnimatedModal";
import { useCallback, useEffect, useMemo, useState } from "react";
import { allRows } from "@/lib/query";
import { scheduleFor, type Schedule as VersionedSchedule, type Assignment } from "@/lib/jornada";
import { Check, X as CloseIcon, ShieldCheck, Plus, X } from "lucide-react";
import { getFunctionErrorMessage, supabase, type AttendanceIncident, type ClockEntry, type Employee } from "@/lib/supabase";

type Schedule = {
  weekday: number;
  starts_at: string;
  ends_at: string;
  grace_minutes: number;
  active: boolean;
  created_at: string;
  updated_at: string;
};

type IncidentDraft = Omit<AttendanceIncident, "id" | "created_at" | "employee">;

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasSchedule, setHasSchedule] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"pending" | "approved" | "rejected" | "all">("all");
  const [saving, setSaving] = useState(false);
  const [notificationFeedback, setNotificationFeedback] = useState<{ incidentId: string; message: string; success: boolean } | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [manualEmployeeId, setManualEmployeeId] = useState("");
  const [manualType, setManualType] = useState<AttendanceIncident["incident_type"]>("missing_check_in");
  const [manualDate, setManualDate] = useState("");
  const [manualEndDate, setManualEndDate] = useState("");
  const usesDateRange = ["vacation", "permission", "sick_leave"].includes(manualType);
  const rangeDays = manualDate && manualEndDate && manualEndDate >= manualDate
    ? Math.round((Date.parse(`${manualEndDate}T12:00:00Z`) - Date.parse(`${manualDate}T12:00:00Z`)) / 86_400_000) + 1 : 0;
  const [manualNote, setManualNote] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    const today = dateInZone(new Date(), timeZone);
    const fromDate = addDays(today, -13);
    const untilDate = addDays(today, 1);

    const [employeesResult, schedulesResult, entriesResult, incidentsResult, versions, assignments] = await Promise.all([
      supabase.from("employees").select("id,name,active").eq("organization_id", organizationId).eq("active", true),
      supabase.from("work_schedules").select("weekday,starts_at,ends_at,grace_minutes,active,created_at,updated_at").eq("organization_id", organizationId).eq("active", true).order("starts_at"),
      supabase.from("effective_clock_entries").select("id,organization_id,employee_id,type,timestamp,source,raw_message,created_at").eq("is_demo",false).eq("organization_id", organizationId)
        .gte("timestamp", zonedDateTime(fromDate, "00:00", timeZone).toISOString())
        .lt("timestamp", zonedDateTime(untilDate, "00:00", timeZone).toISOString())
        .order("timestamp", { ascending: true }),
      supabase.from("attendance_incidents").select("*, employee:employees(id,name,phone)").eq("organization_id", organizationId)
        .order("incident_date", { ascending: false }),
      allRows<{snapshot:VersionedSchedule;effective_from:string;captured_at:string}>((a,b)=>supabase.from("schedule_versions").select("snapshot,effective_from,captured_at").eq("organization_id",organizationId).order("id").range(a,b)),
      allRows<Assignment>((a,b)=>supabase.from("employee_schedule_assignments").select("*").eq("organization_id",organizationId).order("id").range(a,b)),
    ]);

    const queryError = employeesResult.error ?? schedulesResult.error ?? entriesResult.error ?? incidentsResult.error;
    if (queryError) {
      setError(queryError.message);
      setLoading(false);
      return;
    }

    const employees = (employeesResult.data ?? []) as Pick<Employee, "id" | "name" | "active">[];
    const schedules = (schedulesResult.data ?? []) as Schedule[];
    const entries = (entriesResult.data ?? []) as ClockEntry[];
    const previous = (incidentsResult.data ?? []) as AttendanceIncident[];
    setActiveEmployees(employees);
    setHasSchedule(schedules.length > 0);

    const history = versions.map((v)=>({...v.snapshot,effective_from:v.effective_from,captured_at:v.captured_at}));
    const desired = new Map<string, IncidentDraft>();
    const associatedEntries = new Map<string, string | null>();
    const keyFor = (employeeId: string, day: string, type: AttendanceIncident["incident_type"]) => `${employeeId}:${day}:${type}`;

    for (let offset = 13; offset >= 0; offset -= 1) {
      const day = addDays(today, -offset);
      for (const employee of employees) {
        const schedule = scheduleFor(employee.id,day,history,assignments);
        if (!schedule) continue;
      const effectiveDay = schedule.effective_from ?? day;
      if (day < effectiveDay) continue;

      const startsAt = zonedDateTime(day, schedule.starts_at, timeZone);
      const endDay = schedule.ends_at.slice(0, 5) <= schedule.starts_at.slice(0, 5) ? addDays(day, 1) : day;
      const endsAt = zonedDateTime(endDay, schedule.ends_at, timeZone);
      const startDeadline = new Date(startsAt.getTime() + schedule.grace_minutes * 60_000);
      const endDeadline = new Date(endsAt.getTime() + schedule.grace_minutes * 60_000);
      const now = new Date();
      if (now <= startDeadline) continue;

        const leaveExists = previous.some((incident) => incident.source === "manual" && incident.employee_id === employee.id && incident.incident_date === day &&
          (incident.incident_type === "vacation" || incident.incident_type === "permission" || incident.incident_type === "sick_leave") && incident.status === "excused");
        if (leaveExists) continue;
        const employeeEntries = entries.filter((entry) => entry.employee_id === employee.id)
          .filter((entry) => new Date(entry.timestamp) >= new Date(startsAt.getTime() - 4 * 60 * 60_000))
          .filter((entry) => new Date(entry.timestamp) <= new Date(endDeadline.getTime() + 18 * 60 * 60_000));
        const checkIn = employeeEntries.find((entry) => entry.type === "in" && new Date(entry.timestamp) <= endDeadline);
        const checkOut = checkIn ? employeeEntries.find((entry) => entry.type === "out" && new Date(entry.timestamp) > new Date(checkIn.timestamp)) : undefined;

        if (!checkIn) {
          const type = "missing_check_in" as const;
          desired.set(keyFor(employee.id, day, type), {
            organization_id: organizationId, employee_id: employee.id, incident_date: day,
            incident_type: type, scheduled_at: startsAt.toISOString(), detected_at: now.toISOString(),
            related_entry_id: null, status: "open", resolution_note: null, resolved_by: null, resolved_at: null,
          });
        } else if (new Date(checkIn.timestamp) > startDeadline) {
          const type = "late_arrival" as const;
          desired.set(keyFor(employee.id, day, type), {
            organization_id: organizationId, employee_id: employee.id, incident_date: day,
            incident_type: type, scheduled_at: startsAt.toISOString(), detected_at: now.toISOString(),
            related_entry_id: checkIn.id, status: "open", resolution_note: null, resolved_by: null, resolved_at: null,
          });
          associatedEntries.set(keyFor(employee.id, day, type), checkIn.id);
        }

        if (checkIn && now > endDeadline && !checkOut) {
          const type = "missing_check_out" as const;
          desired.set(keyFor(employee.id, day, type), {
            organization_id: organizationId, employee_id: employee.id, incident_date: day,
            incident_type: type, scheduled_at: endsAt.toISOString(), detected_at: now.toISOString(),
            related_entry_id: checkIn.id, status: "open", resolution_note: null, resolved_by: null, resolved_at: null,
          });
          associatedEntries.set(keyFor(employee.id, day, type), checkIn.id);
        }
      }
    }

    const previousByKey = new Map(previous.map((incident) => [keyFor(incident.employee_id, incident.incident_date, incident.incident_type), incident]));
    const staleOpen = previous.filter((incident) => incident.source !== "manual" && incident.status === "open" && !desired.has(keyFor(incident.employee_id, incident.incident_date, incident.incident_type)));
    for (const incident of staleOpen) {
      if (incident.incident_type === "late_arrival") continue;
      const originalCheckIn = incident.incident_type === "missing_check_out" && incident.related_entry_id
        ? entries.find((entry) => entry.id === incident.related_entry_id)
        : undefined;
      const related = entries.find((entry) => entry.employee_id === incident.employee_id &&
        (incident.incident_type === "missing_check_in"
          ? entry.type === "in" && dateInZone(new Date(entry.timestamp), timeZone) === incident.incident_date
          : entry.type === "out" && originalCheckIn !== undefined && new Date(entry.timestamp) > new Date(originalCheckIn.timestamp)));
      if (!related) continue;
      const update = await supabase.from("attendance_incidents").update({
        status: "resolved", resolved_at: new Date().toISOString(), resolved_by: null,
        related_entry_id: related.id,
        resolution_note: `Checada capturada: ${formatAtZone(related.timestamp, timeZone)}.`,
      }).eq("id", incident.id).eq("organization_id", organizationId).eq("status", "open");
      if (update.error) setError(update.error.message);
    }

    const newIncidents = [...desired.entries()]
      .filter(([key]) => !previousByKey.has(key))
      .map(([key, draft]) => ({ ...draft, related_entry_id: associatedEntries.get(key) ?? draft.related_entry_id }));
    if (newIncidents.length) {
      const { data: insertedIncidents, error: upsertError } = await supabase.from("attendance_incidents").upsert(newIncidents, {
        onConflict: "organization_id,employee_id,incident_date,incident_type", ignoreDuplicates: true,
      }).select("id");
      if (upsertError) setError(upsertError.message);
      else if (insertedIncidents?.length) {
        const outcomes = await Promise.all(insertedIncidents.map((incident) => supabase.functions.invoke("whatsapp-send-welcome", {
          body: { action: "incident", incidentId: incident.id, organizationId },
        })));
        const failures = outcomes.filter(({ data, error: sendError }) => sendError || data?.sent !== true);
        if (failures.length) {
          const firstFailure = failures[0];
          const details = firstFailure.error
            ? await getFunctionErrorMessage(firstFailure.error)
            : firstFailure.data?.error;
          setNotificationFeedback({
            incidentId: insertedIncidents[0].id,
            message: `${failures.length} aviso(s) no se enviaron.${details ? ` ${details}` : " Reintenta desde cada incidencia."}`,
            success: false,
          });
        }
        else setNotificationFeedback({ incidentId: insertedIncidents[0].id, message: `${insertedIncidents.length} aviso(s) enviados a WhatsApp.`, success: true });
      }
    }

    const { data: fresh, error: reloadError } = await supabase.from("attendance_incidents")
      .select("*, employee:employees(id,name,phone)").eq("organization_id", organizationId)
      .order("incident_date", { ascending: false }).order("detected_at", { ascending: false });
    if (reloadError) setError(reloadError.message);
    setIncidents((fresh ?? []) as AttendanceIncident[]);
    setLoading(false);
  }, [organizationId, timeZone]);

  useEffect(() => {
    void refresh().catch((e: Error)=>{setError(e.message);setLoading(false);});
    const timer = window.setInterval(() => { void refresh().catch((e: Error)=>setError(e.message)); }, 60_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const openCount = incidents.filter((incident) => incident.status === "open").length;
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
        organization_id: organizationId, employee_id: manualEmployeeId, incident_date: day,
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

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Control</p><h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-900">Incidencias</h1><p className="mt-2 max-w-3xl text-lg text-slate-500">Retardos detectados automáticamente, faltas, permisos, vacaciones e incapacidades con flujo de aprobación.</p></div>
        <button onClick={() => { setManualEmployeeId(""); setManualDate(dateInZone(new Date(), timeZone)); setManualEndDate(dateInZone(new Date(), timeZone)); setManualType("missing_check_in"); setManualNote(""); setShowManual(true); }} className="inline-flex items-center gap-3 rounded-full bg-blue-700 px-8 py-4 text-base font-semibold tracking-wide text-white shadow-md hover:bg-blue-800"><Plus className="h-5 w-5" />Nueva incidencia</button>
      </header>

      {!hasSchedule && !loading && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Configura primero la jornada en <strong>Horarios</strong>; sin horario y tolerancia no se generan incidencias.</div>}
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      {notificationFeedback && <div role={notificationFeedback.success ? "status" : "alert"} className={`rounded-xl border px-4 py-3 text-sm ${notificationFeedback.success ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{notificationFeedback.message}</div>}

      <div className="inline-flex flex-wrap rounded-full bg-slate-100 p-1.5">
        {([ ["pending", `Pendientes${openCount ? ` (${openCount})` : ""}`], ["approved", "Aprobadas"], ["rejected", "Rechazadas"], ["all", "Todas"] ] as const).map(([key, label]) => <button key={key} onClick={() => setStatusFilter(key)} className={`rounded-full px-5 py-2.5 text-sm font-semibold uppercase tracking-wide transition ${statusFilter === key ? "bg-white text-slate-900 shadow" : "text-slate-500 hover:text-slate-800"}`}>{label}</button>)}
      </div>

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white">
        {loading ? <div className="flex h-48 items-center justify-center"><div className="h-9 w-9 animate-spin rounded-full border-b-2 border-blue-700" /></div> : visible.length === 0 ? <div className="px-5 py-14 text-center"><ShieldCheck className="mx-auto h-10 w-10 text-emerald-500" /><p className="mt-3 text-sm font-semibold text-slate-900">No hay incidencias en esta vista</p><p className="mt-1 text-xs text-slate-500">Las incidencias generadas y registradas aparecerán aquí.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[1050px] table-fixed text-left"><thead className="border-b border-slate-200 bg-slate-50/70 text-sm font-semibold uppercase tracking-wide text-slate-500"><tr><th className="w-[11%] px-6 py-5">Fecha</th><th className="w-[16%] px-6 py-5">Empleado</th><th className="w-[10%] px-6 py-5">Tipo</th><th className="w-[29%] px-6 py-5">Descripción</th><th className="w-[14%] px-6 py-5">Estado</th><th className="w-[20%] px-6 py-5 text-right">Acción</th></tr></thead><tbody className="divide-y divide-slate-100">{visible.map((incident) => {
          const rejected = incident.resolution_note?.startsWith("Rechazada:") ?? false;
          const pending = incident.status === "open";
          const stateLabel = pending ? "Pendiente" : rejected ? "Rechazada" : "Aprobada";
          const stateClass = pending ? "border-violet-200 bg-violet-50 text-violet-700" : rejected ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700";
          const description = incident.resolution_note?.replace(/^Rechazada:\s*/, "") || (incident.incident_type === "late_arrival" ? `Entrada esperada ${formatAtZone(incident.scheduled_at, timeZone)}` : incident.incident_type === "missing_check_out" ? `Salida esperada ${formatAtZone(incident.scheduled_at, timeZone)}` : "Sin descripción");
          return <tr key={incident.id} className="align-middle text-slate-700"><td className="whitespace-nowrap px-6 py-6 text-sm capitalize">{dateLabel(incident.incident_date)}</td><td className="px-6 py-6 font-semibold text-slate-900">{incident.employee?.name ?? "Empleado"}</td><td className="px-6 py-6">{labels[incident.incident_type]}{incident.incident_type === "late_arrival" && <span className="ml-2 text-amber-500" aria-label="Retardo">⚡</span>}</td><td className="px-6 py-6 leading-6">{description}{!pending && incident.resolved_by && <span className="mt-1 block text-sm text-slate-400">Revisó: Supervisor</span>}</td><td className="px-6 py-6"><span className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold uppercase tracking-wide ${stateClass}`}><span className="h-2 w-2 rounded-full bg-current" />{stateLabel}</span></td><td className="px-6 py-6 text-right">{pending ? <div className="flex items-center justify-end gap-5"><button onClick={() => void reviewIncident(incident, "approved")} disabled={saving} className="inline-flex items-center gap-2 font-semibold uppercase tracking-wide text-emerald-700 hover:text-emerald-900 disabled:opacity-50"><Check className="h-5 w-5" />Aprobar</button><button onClick={() => void reviewIncident(incident, "rejected")} disabled={saving} className="inline-flex items-center gap-2 font-semibold uppercase tracking-wide text-red-600 hover:text-red-800 disabled:opacity-50"><CloseIcon className="h-5 w-5" />Rechazar</button></div> : <span className="text-slate-400">—</span>}</td></tr>;
        })}</tbody></table></div>}
      </section>

      <AnimatedModal open={showManual} onClose={() => setShowManual(false)} label="Registrar incidencia" dismissible={!saving}><section aria-labelledby="manual-incident-title" className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-slate-50 p-6 shadow-xl sm:p-8" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between"><div><h2 id="manual-incident-title" className="text-2xl font-semibold tracking-tight text-slate-900">Registrar incidencia</h2><p className="mt-2 text-slate-500">Quedará pendiente hasta que un supervisor la apruebe.</p></div><button type="button" onClick={() => setShowManual(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200" aria-label="Cerrar"><X className="h-5 w-5" /></button></div><form onSubmit={(event) => void saveManualIncident(event)} className="mt-7 space-y-5"><label className="block text-sm font-medium text-slate-700">Empleado<select required value={manualEmployeeId} onChange={(event) => setManualEmployeeId(event.target.value)} className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm"><option value="">Selecciona un empleado</option>{activeEmployees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select></label><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium text-slate-700">Tipo<select value={manualType} onChange={(event) => setManualType(event.target.value as AttendanceIncident["incident_type"])} className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm">{(["late_arrival", "missing_check_in", "early_departure", "forgotten_record", "permission", "vacation", "sick_leave", "other"] as const).map((type) => <option key={type} value={type}>{labels[type]}</option>)}</select></label><label className="block text-sm font-medium text-slate-700">{usesDateRange ? "Fecha de inicio" : "Fecha"}<input required type="date" value={manualDate} onChange={(event) => { setManualDate(event.target.value); if (manualEndDate < event.target.value) setManualEndDate(event.target.value); }} className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm" /></label>{usesDateRange && <label className="block text-sm font-medium text-slate-700">Fecha de término<input required type="date" min={manualDate} value={manualEndDate} onChange={(event) => setManualEndDate(event.target.value)} className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm" /></label>}</div>{usesDateRange && <p className="text-sm text-slate-500">{rangeDays} día(s), incluyendo inicio y término. Se registrará una incidencia pendiente por cada día para su revisión y reporte.</p>}<label className="block text-sm font-medium text-slate-700">Descripción<textarea required minLength={3} maxLength={500} value={manualNote} onChange={(event) => setManualNote(event.target.value)} rows={3} placeholder="Detalle o justificación" className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base shadow-sm" /></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-3 pt-1"><button type="button" onClick={() => setShowManual(false)} className="rounded-full border-2 border-slate-300 bg-white px-7 py-3 text-sm font-semibold tracking-wide text-slate-700">Cancelar</button><button type="submit" disabled={saving || !activeEmployees.length || !manualEmployeeId || !manualDate || (usesDateRange && (!rangeDays || rangeDays > 366)) || manualNote.trim().length < 3} className="rounded-full bg-blue-700 px-8 py-3 text-sm font-semibold tracking-wide text-white shadow disabled:opacity-50">{saving ? "Guardando…" : "Guardar"}</button></div></form></section></AnimatedModal>

    </div>
  );
}

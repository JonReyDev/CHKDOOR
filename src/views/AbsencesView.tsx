import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Plus,
  Settings,
  Trash2,
  Users,
} from "lucide-react";
import { dateAt, offsetDate } from "@/lib/jornada";
import { allRows } from "@/lib/query";
import { supabase, type AttendanceIncident, type Employee } from "@/lib/supabase";
import { zonedDateTime } from "@/lib/utils";

type Policy = {
  id: string;
  organization_id: string;
  policy_key: "sick_leave" | "vacation";
  name: string;
  allocation_days: number;
  accrual_period: "year";
  carryover_days: number;
  approval_mode: "automatic" | "manager";
  active: boolean;
};

type Assignment = {
  id: string;
  employee_id: string;
  policy_id: string;
  starts_on: string;
  ends_on: string | null;
};

type Holiday = {
  id: string;
  holiday_date: string;
  name: string;
};

type IncidentRow = AttendanceIncident & {
  employee?: Pick<Employee, "id" | "name"> | null;
};

type PolicyDraft = {
  name: string;
  allocationDays: string;
  carryoverDays: string;
  approvalMode: Policy["approval_mode"];
};

type RequestGroup = {
  id: string;
  employeeId: string;
  employeeName: string;
  incidentType: AttendanceIncident["incident_type"];
  startDate: string;
  endDate: string;
  incidents: IncidentRow[];
  requestMessageId: string | null;
  status: "pending" | "approved" | "rejected" | "resolved";
  note: string;
};

const tabs = [
  { id: "calendar", label: "Calendario", icon: CalendarDays },
  { id: "requests", label: "Solicitudes", icon: ClipboardList },
  { id: "policies", label: "Políticas", icon: Settings },
  { id: "assignments", label: "Asignaciones", icon: Users },
  { id: "holidays", label: "Días festivos", icon: CalendarDays },
] as const;

const absenceLabels: Record<"sick_leave" | "vacation", string> = {
  sick_leave: "Días de enfermedad",
  vacation: "Vacaciones",
};

const requestStatusLabels: Record<RequestGroup["status"], string> = {
  pending: "Pendiente",
  approved: "Aprobada",
  rejected: "Rechazada",
  resolved: "Cerrada",
};

function monthAtOffset(month: string, amount: number) {
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value - 1 + amount, 1, 12)).toISOString().slice(0, 7);
}

function dateLabel(date: string, options: Intl.DateTimeFormatOptions = {}) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
    ...options,
  });
}

function groupRequests(incidents: IncidentRow[], employees: Employee[]): RequestGroup[] {
  const names = new Map(employees.map((employee) => [employee.id, employee.name]));
  const groups = new Map<string, IncidentRow[]>();

  for (const incident of incidents) {
    const key = incident.request_message_id
      ? `whatsapp:${incident.request_message_id}`
      : `manual:${incident.employee_id}:${incident.incident_type}:${incident.resolution_note ?? incident.id}`;
    groups.set(key, [...(groups.get(key) ?? []), incident]);
  }

  return [...groups.entries()].map(([id, rows]) => {
    const sorted = [...rows].sort((a, b) => a.incident_date.localeCompare(b.incident_date));
    const first = sorted[0];
    const status: RequestGroup["status"] = sorted.some((row) => row.status === "open")
      ? "pending"
      : sorted.every((row) => row.status === "excused")
        ? "approved"
        : sorted.some((row) => row.resolution_note?.startsWith("Rechazada:"))
          ? "rejected"
          : "resolved";

    return {
      id,
      employeeId: first.employee_id,
      employeeName: first.employee?.name ?? names.get(first.employee_id) ?? "Empleado",
      incidentType: first.incident_type,
      startDate: first.incident_date,
      endDate: sorted.at(-1)?.incident_date ?? first.incident_date,
      incidents: sorted,
      requestMessageId: first.request_message_id ?? null,
      status,
      note: first.resolution_note ?? "",
    };
  }).sort((a, b) => b.startDate.localeCompare(a.startDate));
}

export default function AbsencesView({
  organizationId,
  timeZone,
}: {
  organizationId: string;
  timeZone: string;
}) {
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]["id"]>("calendar");
  const [month, setMonth] = useState(() => dateAt(new Date(), timeZone).slice(0, 7));
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [incidents, setIncidents] = useState<IncidentRow[]>([]);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [policyDrafts, setPolicyDrafts] = useState<Record<string, PolicyDraft>>({});
  const [assignmentEmployeeId, setAssignmentEmployeeId] = useState("");
  const [assignmentPolicyId, setAssignmentPolicyId] = useState("");
  const [assignmentStart, setAssignmentStart] = useState(() => dateAt(new Date(), timeZone));
  const [assignmentEnd, setAssignmentEnd] = useState("");
  const [holidayDate, setHolidayDate] = useState("");
  const [holidayName, setHolidayName] = useState("");
  const [requestEmployeeId, setRequestEmployeeId] = useState("");
  const [requestPolicyId, setRequestPolicyId] = useState("");
  const [requestStart, setRequestStart] = useState("");
  const [requestEnd, setRequestEnd] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [requestFilter, setRequestFilter] = useState<"pending" | "all" | "approved" | "rejected">("pending");
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [people, leaveIncidents, absencePolicies, policyAssignments, organizationHolidays] = await Promise.all([
        allRows<Employee>((from, to) => supabase.from("employees").select("*").eq("organization_id", organizationId).order("name").range(from, to)),
        allRows<IncidentRow>((from, to) => supabase.from("attendance_incidents").select("*, employee:employees(id,name)").eq("organization_id", organizationId).in("incident_type", ["vacation", "sick_leave"]).order("incident_date", { ascending: false }).range(from, to)),
        allRows<Policy>((from, to) => supabase.from("absence_policies").select("*").eq("organization_id", organizationId).order("name").range(from, to)),
        allRows<Assignment>((from, to) => supabase.from("absence_policy_assignments").select("*").eq("organization_id", organizationId).order("starts_on", { ascending: false }).range(from, to)),
        allRows<Holiday>((from, to) => supabase.from("organization_holidays").select("*").eq("organization_id", organizationId).order("holiday_date").range(from, to)),
      ]);
      setEmployees(people);
      setIncidents(leaveIncidents);
      setPolicies(absencePolicies);
      setAssignments(policyAssignments);
      setHolidays(organizationHolidays);
      setPolicyDrafts(Object.fromEntries(absencePolicies.map((policy) => [policy.id, {
        name: policy.name,
        allocationDays: String(policy.allocation_days),
        carryoverDays: String(policy.carryover_days),
        approvalMode: policy.approval_mode,
      }])));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudieron cargar las ausencias.");
    } finally {
      setLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    void load();
  }, [load]);

  const employeeNames = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee.name])),
    [employees],
  );
  const activeEmployees = useMemo(() => employees.filter((employee) => employee.active), [employees]);
  const policyNames = useMemo(
    () => new Map(policies.map((policy) => [policy.id, policy.name])),
    [policies],
  );
  const requests = useMemo(() => groupRequests(incidents, employees), [incidents, employees]);
  const visibleRequests = requests.filter((request) =>
    requestFilter === "all" ? true : request.status === requestFilter,
  );
  const calendarDays = useMemo(() => {
    const firstOfMonth = `${month}-01`;
    const weekday = new Date(`${firstOfMonth}T12:00:00Z`).getUTCDay();
    const firstGridDate = offsetDate(firstOfMonth, -((weekday + 6) % 7));
    return Array.from({ length: 42 }, (_, index) => offsetDate(firstGridDate, index));
  }, [month]);
  const monthTitle = new Intl.DateTimeFormat("es-MX", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T12:00:00Z`));
  const selectedRequestPolicy = policies.find((policy) => policy.id === requestPolicyId && policy.active);
  const assignedRequestPolicies = policies.filter((policy) =>
    policy.active && assignments.some((assignment) =>
      assignment.employee_id === requestEmployeeId && assignment.policy_id === policy.id,
    ),
  );
  const requestPolicyAssignment = assignments.find((assignment) =>
    assignment.employee_id === requestEmployeeId
      && assignment.policy_id === requestPolicyId
      && requestStart >= assignment.starts_on
      && (!assignment.ends_on || (requestEnd && requestEnd <= assignment.ends_on)),
  );
  const requestDayCount = requestStart && requestEnd && requestStart <= requestEnd
    ? Math.round((Date.parse(`${requestEnd}T12:00:00Z`) - Date.parse(`${requestStart}T12:00:00Z`)) / 86_400_000) + 1
    : 0;

  function updatePolicyDraft(id: string, patch: Partial<PolicyDraft>) {
    setPolicyDrafts((current) => ({
      ...current,
      [id]: { ...current[id], ...patch },
    }));
  }

  async function savePolicy(policy: Policy) {
    const draft = policyDrafts[policy.id];
    const allocationDays = Number(draft?.allocationDays);
    const carryoverDays = Number(draft?.carryoverDays);
    if (!draft?.name.trim() || !Number.isFinite(allocationDays) || allocationDays < 0 || !Number.isFinite(carryoverDays) || carryoverDays < 0) {
      setError("Revisa el nombre y la cantidad de días de la política.");
      return;
    }
    setBusy(policy.id);
    setError("");
    setNotice("");
    const { error: saveError } = await supabase.from("absence_policies").update({
      name: draft.name.trim(),
      allocation_days: allocationDays,
      carryover_days: carryoverDays,
      approval_mode: draft.approvalMode,
      updated_at: new Date().toISOString(),
    }).eq("organization_id", organizationId).eq("id", policy.id);
    if (saveError) setError(saveError.message);
    else {
      setNotice("Política guardada.");
      await load();
    }
    setBusy("");
  }

  async function saveAssignment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assignmentEmployeeId || !assignmentPolicyId || !assignmentStart || (assignmentEnd && assignmentEnd < assignmentStart)) {
      setError("Completa el empleado, la política y un periodo válido.");
      return;
    }
    setBusy("assignment");
    setError("");
    setNotice("");
    const { error: saveError } = await supabase.from("absence_policy_assignments").upsert({
      organization_id: organizationId,
      employee_id: assignmentEmployeeId,
      policy_id: assignmentPolicyId,
      starts_on: assignmentStart,
      ends_on: assignmentEnd || null,
    }, { onConflict: "employee_id,policy_id" });
    if (saveError) setError(saveError.message);
    else {
      setNotice("Asignación guardada.");
      setAssignmentEnd("");
      await load();
    }
    setBusy("");
  }

  async function removeAssignment(assignment: Assignment) {
    setBusy(assignment.id);
    setError("");
    const { error: removeError } = await supabase.from("absence_policy_assignments")
      .delete().eq("organization_id", organizationId).eq("id", assignment.id);
    if (removeError) setError(removeError.message);
    else await load();
    setBusy("");
  }

  async function saveHoliday(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!holidayDate || holidayName.trim().length < 2) {
      setError("Escribe el nombre del día festivo y selecciona su fecha.");
      return;
    }
    setBusy("holiday");
    setError("");
    setNotice("");
    const { error: saveError } = await supabase.from("organization_holidays").insert({
      organization_id: organizationId,
      holiday_date: holidayDate,
      name: holidayName.trim(),
    });
    if (saveError) setError(saveError.message);
    else {
      setNotice("Día festivo agregado.");
      setHolidayDate("");
      setHolidayName("");
      await load();
    }
    setBusy("");
  }

  async function removeHoliday(holiday: Holiday) {
    setBusy(holiday.id);
    setError("");
    const { error: removeError } = await supabase.from("organization_holidays")
      .delete().eq("organization_id", organizationId).eq("id", holiday.id);
    if (removeError) setError(removeError.message);
    else await load();
    setBusy("");
  }

  async function createRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestEmployeeId && selectedRequestPolicy && requestStart && requestEnd && !requestPolicyAssignment) {
      setError("Asigna esta política al empleado para cubrir todo el periodo solicitado.");
      return;
    }
    if (!requestEmployeeId || !selectedRequestPolicy || !requestPolicyAssignment || !requestStart || !requestEnd || requestDayCount < 1 || requestDayCount > 366 || requestNote.trim().length < 3) {
      setError("Completa los datos de la solicitud. El periodo debe tener entre 1 y 366 días.");
      return;
    }
    setBusy("request");
    setError("");
    setNotice("");
    try {
      const { data: userData, error: authError } = await supabase.auth.getUser();
      if (authError || !userData.user) throw new Error("Inicia sesión de nuevo para registrar la solicitud.");

      const { data: conflicts, error: conflictError } = await supabase.from("attendance_incidents")
        .select("id").eq("organization_id", organizationId).eq("employee_id", requestEmployeeId)
        .eq("incident_type", selectedRequestPolicy.policy_key).gte("incident_date", requestStart)
        .lte("incident_date", requestEnd).limit(1);
      if (conflictError) throw new Error(conflictError.message);
      if (conflicts?.length) throw new Error("Ya existe una ausencia del mismo tipo en ese periodo.");

      const now = new Date().toISOString();
      const automaticallyApproved = selectedRequestPolicy.approval_mode === "automatic";
      const note = requestNote.trim();
      const rows = Array.from({ length: requestDayCount }, (_, index) => {
        const day = offsetDate(requestStart, index);
        return {
          organization_id: organizationId,
          employee_id: requestEmployeeId,
          incident_date: day,
          incident_type: selectedRequestPolicy.policy_key,
          source: "manual" as const,
          scheduled_at: zonedDateTime(day, "12:00", timeZone).toISOString(),
          detected_at: now,
          related_entry_id: null,
          status: automaticallyApproved ? "excused" as const : "open" as const,
          resolution_note: automaticallyApproved
            ? `Aprobada automáticamente por política ${selectedRequestPolicy.name}. ${note}`
            : `Periodo: ${requestStart} al ${requestEnd}. ${note}`,
          resolved_by: automaticallyApproved ? userData.user.id : null,
          resolved_at: automaticallyApproved ? now : null,
        };
      });
      const { error: insertError } = await supabase.from("attendance_incidents").insert(rows);
      if (insertError) throw new Error(insertError.message);

      setRequestStart("");
      setRequestEnd("");
      setRequestNote("");
      setNotice(automaticallyApproved
        ? "Ausencia registrada y aprobada automáticamente."
        : "Solicitud registrada; queda pendiente de aprobación.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo registrar la solicitud.");
    } finally {
      setBusy("");
    }
  }

  async function reviewRequest(request: RequestGroup, decision: "approved" | "rejected") {
    setBusy(request.id);
    setError("");
    setNotice("");
    try {
      if (request.requestMessageId) {
        const { error: reviewError } = await supabase.rpc("review_whatsapp_vacation_request", {
          request_id: request.requestMessageId,
          decision,
        });
        if (reviewError) throw new Error(reviewError.message);
      } else {
        const { data: userData, error: authError } = await supabase.auth.getUser();
        if (authError || !userData.user) throw new Error("Inicia sesión de nuevo para revisar la solicitud.");
        const now = new Date().toISOString();
        const updateResult = await supabase.from("attendance_incidents").update({
          status: decision === "approved" ? "excused" : "resolved",
          resolution_note: decision === "rejected" ? `Rechazada: ${request.note}` : request.note,
          resolved_by: userData.user.id,
          resolved_at: now,
        }).eq("organization_id", organizationId)
          .in("id", request.incidents.map((incident) => incident.id))
          .eq("status", "open")
          .select("id");
        if (updateResult.error) throw new Error(updateResult.error.message);
        if (!updateResult.data?.length) throw new Error("La solicitud ya cambió. Actualiza la pantalla.");

        if (decision === "approved") {
          const { error: coverError } = await supabase.from("attendance_incidents").update({
            status: "excused",
            resolution_note: `Cubierta por ${absenceLabels[request.incidentType as "sick_leave" | "vacation"]?.toLowerCase() ?? "ausencia"} aprobada.`,
            resolved_by: userData.user.id,
            resolved_at: now,
          }).eq("organization_id", organizationId).eq("employee_id", request.employeeId)
            .eq("incident_type", "missing_check_in").eq("status", "open")
            .in("incident_date", request.incidents.map((incident) => incident.incident_date));
          if (coverError) throw new Error(coverError.message);
        }
      }
      setNotice(decision === "approved" ? "Solicitud aprobada." : "Solicitud rechazada.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo revisar la solicitud.");
    } finally {
      setBusy("");
    }
  }

  const tabButton = (tab: (typeof tabs)[number]) => {
    const Icon = tab.icon;
    const selected = activeTab === tab.id;
    return (
      <button
        key={tab.id}
        type="button"
        role="tab"
        aria-selected={selected}
        onClick={() => { setActiveTab(tab.id); setError(""); setNotice(""); }}
        className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
          selected ? "border-teal-600 text-teal-700" : "border-transparent text-gray-500 hover:text-gray-800"
        }`}
      >
        <Icon className="h-4 w-4" />
        {tab.label}
      </button>
    );
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-bold text-gray-900">Ausencias</h1>
        <p className="mt-2 text-sm text-gray-500">
          Administra solicitudes, políticas, asignaciones y días festivos de la empresa.
        </p>
      </header>

      <div role="tablist" aria-label="Secciones de ausencias" className="flex gap-1 overflow-x-auto border-b border-gray-200">
        {tabs.map(tabButton)}
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-green-100 bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
      {loading ? (
        <p role="status" className="rounded-2xl border border-gray-100 bg-white p-8 text-sm text-gray-500">Cargando ausencias…</p>
      ) : (
        <>
          {activeTab === "calendar" && (
            <section aria-label="Calendario de ausencias" className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-5">
                <div>
                  <h2 className="text-xl font-semibold capitalize text-gray-900">Calendario</h2>
                  <p className="mt-1 text-sm capitalize text-gray-500">{monthTitle}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setMonth(monthAtOffset(month, -1))} aria-label="Mes anterior" className="rounded-lg border border-gray-200 p-2 text-gray-600 hover:bg-gray-50"><ChevronLeft className="h-4 w-4" /></button>
                  <button type="button" onClick={() => setMonth(dateAt(new Date(), timeZone).slice(0, 7))} className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Hoy</button>
                  <button type="button" onClick={() => setMonth(monthAtOffset(month, 1))} aria-label="Mes siguiente" className="rounded-lg border border-gray-200 p-2 text-gray-600 hover:bg-gray-50"><ChevronRight className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50 text-center text-xs font-semibold uppercase text-gray-500">
                {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((day) => <div key={day} className="py-3">{day}</div>)}
              </div>
              <div className="grid grid-cols-7">
                {calendarDays.map((day) => {
                  const inMonth = day.startsWith(month);
                  const dayIncidents = incidents.filter((incident) => incident.incident_date === day);
                  const dayHolidays = holidays.filter((holiday) => holiday.holiday_date === day);
                  return (
                    <article key={day} className={`min-h-28 border-b border-r border-gray-100 p-2 ${inMonth ? "bg-white" : "bg-gray-50/70"}`}>
                      <p className={`mb-2 text-xs font-semibold ${inMonth ? "text-gray-700" : "text-gray-300"}`}>
                        {Number(day.slice(-2))}
                      </p>
                      <div className="space-y-1">
                        {dayHolidays.slice(0, 2).map((holiday) => (
                          <p key={holiday.id} title={holiday.name} className="truncate rounded-md bg-green-50 px-1.5 py-1 text-[10px] font-medium text-green-800">{holiday.name}</p>
                        ))}
                        {dayIncidents.slice(0, 3).map((incident) => (
                          <p
                            key={incident.id}
                            title={`${incident.employee?.name ?? employeeNames.get(incident.employee_id) ?? "Empleado"} · ${absenceLabels[incident.incident_type as "sick_leave" | "vacation"]}`}
                            className={`truncate rounded-md px-1.5 py-1 text-[10px] font-medium ${
                              incident.status === "open" ? "bg-amber-50 text-amber-800"
                                : incident.incident_type === "sick_leave" ? "bg-red-50 text-red-700"
                                  : "bg-blue-50 text-blue-700"
                            }`}
                          >
                            {incident.employee?.name ?? employeeNames.get(incident.employee_id) ?? "Empleado"} · {incident.incident_type === "sick_leave" ? "Enfermedad" : "Vacaciones"}
                          </p>
                        ))}
                        {dayHolidays.length + dayIncidents.length > 5 && (
                          <p className="px-1 text-[10px] text-gray-500">+{dayHolidays.length + dayIncidents.length - 5} más</p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-4 p-4 text-xs text-gray-600">
                <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-blue-500" />Vacaciones aprobadas</span>
                <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-red-500" />Enfermedad aprobada</span>
                <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-amber-500" />Pendiente</span>
                <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-green-500" />Día festivo</span>
              </div>
            </section>
          )}

          {activeTab === "requests" && (
            <section className="space-y-5">
              <form onSubmit={(event) => void createRequest(event)} className="rounded-2xl border border-gray-200 bg-white p-5">
                <div className="mb-4">
                  <h2 className="text-lg font-semibold text-gray-900">Registrar solicitud de ausencia</h2>
                  <p className="mt-1 text-sm text-gray-500">La política define si se aprueba automáticamente o requiere autorización de gerente.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-sm font-medium text-gray-700">Empleado
                    <select required value={requestEmployeeId} onChange={(event) => { setRequestEmployeeId(event.target.value); setRequestPolicyId(""); }} className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5">
                      <option value="">Selecciona empleado</option>
                      {activeEmployees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-medium text-gray-700">Política
                    <select required value={requestPolicyId} onChange={(event) => setRequestPolicyId(event.target.value)} className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5">
                      <option value="">Selecciona política</option>
                      {assignedRequestPolicies.map((policy) => <option key={policy.id} value={policy.id}>{policy.name}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-medium text-gray-700">Desde
                    <input required type="date" value={requestStart} onChange={(event) => { setRequestStart(event.target.value); if (requestEnd && event.target.value > requestEnd) setRequestEnd(event.target.value); }} className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5" />
                  </label>
                  <label className="text-sm font-medium text-gray-700">Hasta
                    <input required type="date" min={requestStart || undefined} value={requestEnd} onChange={(event) => setRequestEnd(event.target.value)} className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5" />
                  </label>
                </div>
                <label className="mt-4 block text-sm font-medium text-gray-700">Motivo
                  <textarea required minLength={3} maxLength={500} rows={2} value={requestNote} onChange={(event) => setRequestNote(event.target.value)} className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5" placeholder="Describe brevemente el motivo" />
                </label>
                {requestEmployeeId && !assignedRequestPolicies.length && <p className="mt-3 text-xs text-amber-700">Primero asigna una política a este empleado en la pestaña Asignaciones.</p>}
                {selectedRequestPolicy && <p className="mt-3 text-xs text-gray-500">
                  {requestDayCount || 0} día(s) · {selectedRequestPolicy.approval_mode === "automatic" ? "Aprobación automática" : "Pendiente de aprobación del gerente"} · {selectedRequestPolicy.allocation_days} días por año.
                  {requestStart && requestEnd && !requestPolicyAssignment && " La asignación debe cubrir todo el periodo."}
                </p>}
                <button type="submit" disabled={busy === "request" || loading || !activeEmployees.length || !policies.some((policy) => policy.active)} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50">
                  <Plus className="h-4 w-4" />{busy === "request" ? "Guardando…" : "Registrar solicitud"}
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">Solicitudes</h2>
                  <p className="text-sm text-gray-500">{requests.filter((request) => request.status === "pending").length} pendientes</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {([["pending", "Pendientes"], ["all", "Todas"], ["approved", "Aprobadas"], ["rejected", "Rechazadas"]] as const).map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={requestFilter === id} onClick={() => setRequestFilter(id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${requestFilter === id ? "bg-teal-700 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
                {visibleRequests.length ? visibleRequests.map((request) => (
                  <article key={request.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 p-4 last:border-0">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-gray-900">{request.employeeName}</h3>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${request.status === "pending" ? "bg-amber-50 text-amber-800" : request.status === "approved" ? "bg-green-50 text-green-800" : request.status === "rejected" ? "bg-red-50 text-red-700" : "bg-gray-100 text-gray-600"}`}>{requestStatusLabels[request.status]}</span>
                      </div>
                      <p className="mt-1 text-sm text-gray-600">{absenceLabels[request.incidentType as "sick_leave" | "vacation"]} · {dateLabel(request.startDate)}{request.endDate !== request.startDate ? ` – ${dateLabel(request.endDate)}` : ""} · {request.incidents.length} día(s)</p>
                      {request.note && <p className="mt-1 max-w-3xl truncate text-xs text-gray-500" title={request.note}>{request.note}</p>}
                      {request.incidents.some((incident) => incident.source === "whatsapp") && <p className="mt-1 text-xs text-teal-700">Recibida por WhatsApp</p>}
                    </div>
                    {request.status === "pending" && <div className="flex gap-2">
                      <button type="button" disabled={busy === request.id} onClick={() => void reviewRequest(request, "approved")} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Aprobar</button>
                      <button type="button" disabled={busy === request.id} onClick={() => void reviewRequest(request, "rejected")} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50">Rechazar</button>
                    </div>}
                  </article>
                )) : <p className="p-8 text-center text-sm text-gray-500">No hay solicitudes en esta vista.</p>}
              </div>
            </section>
          )}

          {activeTab === "policies" && (
            <section className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Políticas de ausencia</h2>
                <p className="mt-1 text-sm text-gray-500">Configura los días asignados, el traspaso y el tipo de aprobación.</p>
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                {policies.map((policy) => {
                  const draft = policyDrafts[policy.id];
                  return (
                    <form key={policy.id} onSubmit={(event) => { event.preventDefault(); void savePolicy(policy); }} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5">
                      <div>
                        <h3 className="text-lg font-semibold text-gray-900">{draft?.name || policy.name}</h3>
                        <p className="mt-1 text-sm text-gray-500">{policy.policy_key === "sick_leave" ? "Licencia para uso personal, citas médicas o cuidado de un familiar enfermo." : "Vacaciones anuales pagadas para descanso y tiempo personal."}</p>
                      </div>
                      <label className="block text-sm font-medium text-gray-700">Nombre de la política
                        <input required maxLength={120} value={draft?.name ?? policy.name} onChange={(event) => updatePolicyDraft(policy.id, { name: event.target.value })} className="mt-1 block w-full rounded-xl border border-gray-200 px-3 py-2.5" />
                      </label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-sm font-medium text-gray-700">Cantidad de asignación (días)
                          <input required type="number" min="0" step="0.5" value={draft?.allocationDays ?? policy.allocation_days} onChange={(event) => updatePolicyDraft(policy.id, { allocationDays: event.target.value })} className="mt-1 block w-full rounded-xl border border-gray-200 px-3 py-2.5" />
                        </label>
                        <label className="block text-sm font-medium text-gray-700">Tipo de acumulación
                          <input readOnly value="Por año" className="mt-1 block w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-gray-500" />
                        </label>
                        <label className="block text-sm font-medium text-gray-700">Días de traspaso
                          <input required type="number" min="0" step="0.5" value={draft?.carryoverDays ?? policy.carryover_days} onChange={(event) => updatePolicyDraft(policy.id, { carryoverDays: event.target.value })} className="mt-1 block w-full rounded-xl border border-gray-200 px-3 py-2.5" />
                        </label>
                        <label className="block text-sm font-medium text-gray-700">Tipo de aprobación
                          <select value={draft?.approvalMode ?? policy.approval_mode} onChange={(event) => updatePolicyDraft(policy.id, { approvalMode: event.target.value as Policy["approval_mode"] })} className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5">
                            <option value="automatic">Automático</option>
                            <option value="manager">Gerente</option>
                          </select>
                        </label>
                      </div>
                      <p className="text-xs text-gray-500">{Number(draft?.carryoverDays ?? policy.carryover_days) === 0 ? "Sin traspaso" : `${draft?.carryoverDays ?? policy.carryover_days} días de traspaso`}</p>
                      <button type="submit" disabled={busy === policy.id} className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy === policy.id ? "Guardando…" : "Guardar política"}</button>
                    </form>
                  );
                })}
                {!policies.length && <p className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-800">No se encontraron políticas. Actualiza la página o revisa que la migración de ausencias esté aplicada.</p>}
              </div>
            </section>
          )}

          {activeTab === "assignments" && (
            <section className="space-y-5">
              <form onSubmit={(event) => void saveAssignment(event)} className="rounded-2xl border border-gray-200 bg-white p-5">
                <h2 className="text-lg font-semibold text-gray-900">Asignar política a empleados</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-sm font-medium text-gray-700">Empleado
                    <select required value={assignmentEmployeeId} onChange={(event) => setAssignmentEmployeeId(event.target.value)} className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5">
                      <option value="">Selecciona empleado</option>
                      {activeEmployees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-medium text-gray-700">Política
                    <select required value={assignmentPolicyId} onChange={(event) => setAssignmentPolicyId(event.target.value)} className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5">
                      <option value="">Selecciona política</option>
                      {policies.filter((policy) => policy.active).map((policy) => <option key={policy.id} value={policy.id}>{policy.name} · {policy.allocation_days} días/año</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-medium text-gray-700">Vigente desde
                    <input required type="date" value={assignmentStart} onChange={(event) => setAssignmentStart(event.target.value)} className="mt-1 block w-full rounded-xl border border-gray-200 px-3 py-2.5" />
                  </label>
                  <label className="text-sm font-medium text-gray-700">Vigente hasta (opcional)
                    <input type="date" min={assignmentStart} value={assignmentEnd} onChange={(event) => setAssignmentEnd(event.target.value)} className="mt-1 block w-full rounded-xl border border-gray-200 px-3 py-2.5" />
                  </label>
                </div>
                <button type="submit" disabled={busy === "assignment"} className="mt-4 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy === "assignment" ? "Guardando…" : "Guardar asignación"}</button>
              </form>
              <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr>{["Empleado", "Política", "Asignación anual", "Vigencia", ""].map((heading) => <th key={heading || "action"} className="px-4 py-3">{heading}</th>)}</tr></thead>
                  <tbody className="divide-y divide-gray-100">
                    {assignments.map((assignment) => {
                      const policy = policies.find((item) => item.id === assignment.policy_id);
                      return <tr key={assignment.id}>
                        <td className="px-4 py-3 font-medium text-gray-900">{employeeNames.get(assignment.employee_id) ?? "Empleado"}</td>
                        <td className="px-4 py-3">{policyNames.get(assignment.policy_id) ?? "Política"}</td>
                        <td className="px-4 py-3">{policy ? `${policy.allocation_days} días/año` : "—"}</td>
                        <td className="px-4 py-3">{dateLabel(assignment.starts_on)} – {assignment.ends_on ? dateLabel(assignment.ends_on) : "Sin fecha de término"}</td>
                        <td className="px-4 py-3 text-right"><button type="button" disabled={busy === assignment.id} onClick={() => void removeAssignment(assignment)} aria-label={`Eliminar asignación de ${employeeNames.get(assignment.employee_id) ?? "empleado"}`} className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button></td>
                      </tr>;
                    })}
                  </tbody>
                </table>
                {!assignments.length && <p className="p-8 text-center text-sm text-gray-500">Todavía no hay políticas asignadas a empleados.</p>}
              </div>
            </section>
          )}

          {activeTab === "holidays" && (
            <section className="space-y-5">
              <form onSubmit={(event) => void saveHoliday(event)} className="flex flex-wrap items-end gap-3 rounded-2xl border border-gray-200 bg-white p-5">
                <label className="min-w-52 flex-1 text-sm font-medium text-gray-700">Nombre del día festivo
                  <input required minLength={2} maxLength={120} value={holidayName} onChange={(event) => setHolidayName(event.target.value)} className="mt-1 block w-full rounded-xl border border-gray-200 px-3 py-2.5" placeholder="Ej. Día de la Independencia" />
                </label>
                <label className="text-sm font-medium text-gray-700">Fecha
                  <input required type="date" value={holidayDate} onChange={(event) => setHolidayDate(event.target.value)} className="mt-1 block rounded-xl border border-gray-200 px-3 py-2.5" />
                </label>
                <button type="submit" disabled={busy === "holiday"} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Plus className="h-4 w-4" />{busy === "holiday" ? "Agregando…" : "Agregar día festivo"}</button>
              </form>
              <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
                {holidays.map((holiday) => (
                  <article key={holiday.id} className="flex items-center justify-between gap-4 border-b border-gray-100 p-4 last:border-0">
                    <div><h3 className="font-semibold text-gray-900">{holiday.name}</h3><p className="mt-1 text-sm text-gray-500">{dateLabel(holiday.holiday_date)}</p></div>
                    <button type="button" disabled={busy === holiday.id} onClick={() => void removeHoliday(holiday)} aria-label={`Eliminar ${holiday.name}`} className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
                  </article>
                ))}
                {!holidays.length && <p className="p-8 text-center text-sm text-gray-500">Agrega los días festivos que quieras mostrar en el calendario.</p>}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

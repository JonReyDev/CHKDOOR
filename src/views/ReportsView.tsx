import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, type AttendanceIncident, type ClockEntry, type Employee } from '@/lib/supabase';
import { calculateJourneys, dateAt, offsetDate, scheduleFor, weekStart, weeklyLimit, type Schedule, type Assignment } from '@/lib/jornada';
import { allRows } from '@/lib/query';
import { formatDate, formatHours, isValidCurp, zonedDateTime } from '@/lib/utils';
import JourneyReviewPanel from '@/views/JourneyReviewPanel';
import { reportPeriod, summarizeByDepartment, summarizeJourneysByEmployee, type ReportPeriodMode } from '@/lib/report-period';
import { attendanceIncidentCode, buildAttendanceDocumentPdf, buildAttendanceDocumentRows, csvCell, formatBreakSpans, formatReportTime, isMexicanRfc, serializeAttendanceDocumentJson } from '@/lib/attendance-document';
import { INCIDENT_CATALOG, INCIDENT_CATALOG_BY_CODE, type CatalogIncidentCode, type IncidentCatalogEntry } from '@/lib/incident-catalog';

type Approval = { organization_id: string; employee_id: string; work_date: string; approved_hours: number; status: 'approved' | 'rejected'; compensation_method?: 'payment' | 'rest'; compensatory_rest_date?: string | null };
type WorkCenter = { id: string; organization_id: string; name: string; address: string; active: boolean };
type WorkCenterAssignment = { employee_id: string; work_center_id: string; starts_on: string; ends_on: string | null };
type OrganizationRecord = { legal_name: string; rfc: string; imss_employer_registration: string };
type AuditEntry = { entity_id: string; actor_id: string | null; actor_name: string | null; occurred_at: string };
const splitInto = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
function datesBetween(startDate: string, endDate: string) {
  const days: string[] = [];
  for (let day = startDate; day <= endDate; day = offsetDate(day, 1)) days.push(day);
  return days;
}
function scheduledJourneyKind(schedule: Schedule | undefined) {
  if (!schedule) return 'No aplica';
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const start = minutes(schedule.starts_at);
  const end = minutes(schedule.ends_at) <= start ? minutes(schedule.ends_at) + 1440 : minutes(schedule.ends_at);
  let night = 0;
  for (let minute = start; minute < end; minute += 1) {
    const localMinute = minute % 1440;
    if (localMinute >= 1200 || localMinute < 360) night += 1;
  }
  return night >= 210 ? 'nocturna' : night ? 'mixta' : 'diurna';
}
function scheduleOptionCount(employeeId: string, day: string, schedules: Schedule[], assignments: Assignment[]) {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  const assignment = assignments.find((item) => item.employee_id === employeeId && item.starts_on <= day && (!item.ends_on || item.ends_on >= day));
  const versions = new Map<string, Schedule>();
  for (const schedule of schedules) {
    if (schedule.weekday !== weekday || (schedule.effective_from && schedule.effective_from > day)) continue;
    const key = `${schedule.name}:${schedule.weekday}`;
    const previous = versions.get(key);
    if (!previous || `${schedule.effective_from ?? ''}:${schedule.captured_at ?? ''}` >= `${previous.effective_from ?? ''}:${previous.captured_at ?? ''}`) versions.set(key, schedule);
  }
  return [...versions.values()].filter((schedule) => schedule.active && (!assignment || schedule.name === assignment.schedule_name)).length;
}
export default function ReportsView({ organizationId, timeZone, overtimeOnly = false }: { organizationId: string; timeZone: string; overtimeOnly?: boolean }) {
  const [showOvertime, setShowOvertime] = useState(overtimeOnly);
  useEffect(() => { setShowOvertime(overtimeOnly); }, [overtimeOnly]);
  const today = dateAt(new Date(), timeZone);
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode | 'custom'>('week');
  const [periodAnchor, setPeriodAnchor] = useState(today);
  const [startDate, setStartDate] = useState(() => weekStart(today));
  const [endDate, setEndDate] = useState(() => offsetDate(weekStart(today), 6));
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [entries, setEntries] = useState<ClockEntry[]>([]);
  const [rawEntries, setRawEntries] = useState<ClockEntry[]>([]);
  const [incidents, setIncidents] = useState<AttendanceIncident[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [workCenters, setWorkCenters] = useState<WorkCenter[]>([]);
  const [workCenterAssignments, setWorkCenterAssignments] = useState<WorkCenterAssignment[]>([]);
  const [organizationRecord, setOrganizationRecord] = useState<OrganizationRecord | null>(null);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [employeeId, setEmployeeId] = useState('all');
  const [department, setDepartment] = useState('all');
  const [workCenterId, setWorkCenterId] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [compensationMethods, setCompensationMethods] = useState<Record<string, 'payment' | 'rest'>>({});
  const [restDates, setRestDates] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [centerAssignReason, setCenterAssignReason] = useState('');
  const [centerAssigning, setCenterAssigning] = useState(false);
  const [error, setError] = useState('');
  const [revision,setRevision]=useState('0');
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    setLoading(true); setError('');
    try {
      if (!startDate || !endDate || startDate > endDate || (periodMode === 'custom' && endDate > dateAt(new Date(), timeZone)) || Date.parse(endDate) - Date.parse(startDate) > 366 * 86_400_000) throw new Error('Selecciona un periodo válido de hasta un año.');
      const before=await supabase.rpc('journey_revision',{target_org:organizationId});
      if(before.error)throw new Error(before.error.message);
      const from = zonedDateTime(offsetDate(weekStart(startDate), -1), '00:00', timeZone).toISOString();
      const until = zonedDateTime(offsetDate(endDate, 2), '00:00', timeZone).toISOString();
      const [people, punches, versions, shifts, reviews, organization, centers, centerAssignments, incidentRows, rawWindow] = await Promise.all([
        allRows<Employee>((a,b) => supabase.from('employees').select('*').eq('organization_id',organizationId).order('id').range(a,b)),
        allRows<ClockEntry>((a,b) => supabase.from('effective_clock_entries').select('*').eq('organization_id',organizationId).eq('is_demo',false).gte('timestamp',from).lt('timestamp',until).order('timestamp').order('id').range(a,b)),
        allRows<{ snapshot: Schedule; effective_from: string; captured_at: string }>((a,b) => supabase.from('schedule_versions').select('snapshot,effective_from,captured_at').eq('organization_id',organizationId).lte('effective_from',endDate).order('id').range(a,b)),
        allRows<Assignment>((a,b) => supabase.from('employee_schedule_assignments').select('*').eq('organization_id',organizationId).order('id').range(a,b)),
        allRows<Approval>((a,b) => supabase.from('overtime_approvals').select('*').eq('organization_id',organizationId).or(`and(work_date.gte.${weekStart(startDate)},work_date.lte.${endDate}),and(compensatory_rest_date.gte.${startDate},compensatory_rest_date.lte.${endDate})`).order('id').range(a,b)),
        supabase.from('organizations').select('legal_name,rfc,imss_employer_registration').eq('id',organizationId).single(),
        allRows<WorkCenter>((a,b) => supabase.from('work_centers').select('id,organization_id,name,address,active').eq('organization_id',organizationId).order('name').range(a,b)),
        allRows<WorkCenterAssignment>((a,b) => supabase.from('employee_work_center_assignments').select('employee_id,work_center_id,starts_on,ends_on').eq('organization_id',organizationId).order('starts_on').range(a,b)),
        allRows<AttendanceIncident>((a,b) => supabase.from('attendance_incidents').select('*').eq('organization_id',organizationId).gte('incident_date',startDate).lte('incident_date',endDate).order('incident_date').range(a,b)),
        allRows<ClockEntry>((a,b) => supabase.from('clock_entries').select('*').eq('organization_id',organizationId).eq('is_demo',false).gte('timestamp',from).lt('timestamp',until).order('timestamp').order('id').range(a,b)),
      ]);
      if (organization.error) throw new Error(organization.error.message);
      const rawIds = new Set(rawWindow.map((entry) => entry.id));
      const correctionChildren = (await Promise.all(splitInto([...rawIds], 100).map((ids) =>
        allRows<ClockEntry>((a,b) => supabase.from('clock_entries').select('*').eq('organization_id',organizationId).in('correction_of_entry_id',ids).order('timestamp').order('id').range(a,b)),
      ))).flat();
      const parentIds = [...new Set([...rawWindow, ...correctionChildren].map((entry) => entry.correction_of_entry_id).filter((id): id is string => typeof id === 'string' && !rawIds.has(id)))];
      const correctionParents = (await Promise.all(splitInto(parentIds, 100).map((ids) =>
        allRows<ClockEntry>((a,b) => supabase.from('clock_entries').select('*').eq('organization_id',organizationId).in('id',ids).order('timestamp').order('id').range(a,b)),
      ))).flat();
      const fullRawEntries = [...new Map([...rawWindow, ...correctionChildren, ...correctionParents].map((entry) => [entry.id, entry])).values()];
      const evidenceIds = [...new Set(fullRawEntries.filter((entry) => entry.correction_of_entry_id || entry.source === 'manual').map((entry) => entry.id))];
      const auditRows = (await Promise.all(splitInto(evidenceIds, 100).map((ids) =>
        allRows<AuditEntry>((a,b) => supabase.from('journey_audit').select('entity_id,actor_id,actor_name,occurred_at').eq('organization_id',organizationId).eq('entity','clock_entries').in('entity_id',ids).order('id').range(a,b)),
      ))).flat();
      const after=await supabase.rpc('journey_revision',{target_org:organizationId});
      if(after.error)throw new Error(after.error.message);
      if(before.data!==after.data)throw new Error('Los datos cambiaron durante la consulta. Pulsa Actualizar.');
      if (current !== request.current) return;
      setRevision(after.data as string);
      setEmployees(people); setEntries(punches); setRawEntries(fullRawEntries); setAuditEntries(auditRows);
      setDepartment((selected) => selected === 'all' || people.some((employee) => (employee.department?.trim() || 'Sin departamento') === selected) ? selected : 'all');
      setIncidents(incidentRows); setWorkCenters(centers); setWorkCenterAssignments(centerAssignments);
      setOrganizationRecord(organization.data);
      setWorkCenterId((selected) => centers.some((center) => center.id === selected && center.active) ? selected : centers.find((center) => center.active)?.id ?? '');
      setSchedules(versions.map((v) => ({ ...v.snapshot, effective_from: v.effective_from, captured_at: v.captured_at }))); setAssignments(shifts); setApprovals(reviews);
    } catch (e) { if (current === request.current) setError(e instanceof Error ? e.message : 'No se pudo cargar el reporte.'); }
    finally { if (current === request.current) setLoading(false); }
  },[organizationId,timeZone,startDate,endDate,periodMode]);
  useEffect(() => { void load(); return () => { request.current += 1; }; },[load]);
  const journeys = useMemo(() => calculateJourneys(entries,schedules,assignments,timeZone),[entries,schedules,assignments,timeZone]);
  const names = new Map(employees.map((e) => [e.id,e.name]));
  const employeeById = useMemo(() => new Map(employees.map((employee) => [employee.id, employee])), [employees]);
  const departmentByEmployee = useMemo(() => new Map(employees.map((employee) => [employee.id, employee.department?.trim() || 'Sin departamento'])), [employees]);
  const departmentOptions = [...new Set(departmentByEmployee.values())].sort((a, b) => a.localeCompare(b, 'es-MX'));
  const employeeMatchesFilters = (id: string) => (employeeId === 'all' || id === employeeId)
    && (department === 'all' || departmentByEmployee.get(id) === department);
  const visible = journeys.filter((j) => j.date >= startDate && j.date <= endDate && employeeMatchesFilters(j.employeeId));
  const time = (value: string) => value ? new Date(value).toLocaleTimeString('es-MX',{timeZone,hour:'2-digit',minute:'2-digit'}) : '—';
  const selectedCenter = workCenters.find((center) => center.id === workCenterId && center.active);
  const entryById = useMemo(() => new Map(entries.map((entry) => [entry.id, entry])), [entries]);
  const rawEntryById = useMemo(() => new Map(rawEntries.map((entry) => [entry.id, entry])), [rawEntries]);
  const auditByEntryId = useMemo(() => new Map(auditEntries.map((entry) => [entry.entity_id, entry])), [auditEntries]);
  const correctionsByDay = useMemo(() => {
    const corrections = new Map<string, string[]>();
    for (const corrected of rawEntries.filter((entry) => entry.correction_of_entry_id && entry.work_center_id === selectedCenter?.id)) {
      const original = rawEntryById.get(corrected.correction_of_entry_id ?? '');
      const originalDate = original ? dateAt(original.timestamp, timeZone) : dateAt(corrected.timestamp, timeZone);
      if (originalDate < startDate || originalDate > endDate) continue;
      const audit = auditByEntryId.get(corrected.id);
      const originalValue = original ? `${original.type} ${formatReportTime(original.timestamp, timeZone)}` : 'Dato anterior no disponible';
      const newValue = corrected.correction_action === 'void' ? 'Anulado' : `${corrected.type} ${formatReportTime(corrected.timestamp, timeZone)}`;
      const actor = audit?.actor_name ?? audit?.actor_id ?? corrected.recorded_by ?? 'Autor no disponible';
      const changedAt = audit ? `${dateAt(audit.occurred_at, timeZone)} ${formatReportTime(audit.occurred_at, timeZone)}` : `${dateAt(corrected.created_at, timeZone)} ${formatReportTime(corrected.created_at, timeZone)}`;
      const key = `${corrected.employee_id}:${originalDate}`;
      corrections.set(key, [...(corrections.get(key) ?? []), `${originalValue} -> ${newValue}; ${actor}; ${changedAt}`]);
    }
    return corrections;
  }, [rawEntries, rawEntryById, auditByEntryId, selectedCenter, timeZone, startDate, endDate]);
  const dailyRows = visible.map((journey) => ({
    journey,
    employee: names.get(journey.employeeId) ?? 'Empleado',
    interval: `${journey.checkIn ? time(journey.checkIn) : 'Entrada pendiente'} a ${journey.checkOut ? time(journey.checkOut) : 'Salida pendiente'}`,
    hours: journey.worked === null ? 'Pendiente' : formatHours(journey.worked + journey.breakHours),
    rest: journey.worked === null ? 'Pendiente' : journey.breakHours > 0 ? formatHours(journey.breakHours) : 'No',
  }));
  const formalDocument = useMemo(() => {
    if (!selectedCenter) return { rows: [] as string[][], ambiguousSchedule: false };
    const centerIncidents = incidents.filter((incident) => incident.work_center_id === selectedCenter.id && incident.incident_date >= startDate && incident.incident_date <= endDate);
    const centerJourneys = journeys.filter((journey) => {
      const startEntry = entryById.get(journey.id);
      return journey.date >= startDate && journey.date <= endDate && startEntry?.work_center_id === selectedCenter.id;
    });
    const centerAssignments = workCenterAssignments.filter((assignment) =>
      assignment.work_center_id === selectedCenter.id && assignment.starts_on <= endDate && (!assignment.ends_on || assignment.ends_on >= startDate),
    );
    const employeeDays = new Map<string, Set<string>>();
    for (const assignment of centerAssignments) {
      const from = assignment.starts_on > startDate ? assignment.starts_on : startDate;
      const to = assignment.ends_on && assignment.ends_on < endDate ? assignment.ends_on : endDate;
      const days = employeeDays.get(assignment.employee_id) ?? new Set<string>();
      for (const day of datesBetween(from, to)) days.add(day);
      employeeDays.set(assignment.employee_id, days);
    }
    for (const journey of centerJourneys) {
      const days = employeeDays.get(journey.employeeId) ?? new Set<string>();
      days.add(journey.date); employeeDays.set(journey.employeeId, days);
    }
    for (const incident of centerIncidents) {
      const days = employeeDays.get(incident.employee_id) ?? new Set<string>();
      days.add(incident.incident_date); employeeDays.set(incident.employee_id, days);
    }
    for (const approval of approvals.filter((item) => item.status === 'approved' && item.compensation_method === 'rest' && item.compensatory_rest_date && item.compensatory_rest_date >= startDate && item.compensatory_rest_date <= endDate)) {
      const assignedToCenter = employeeById.get(approval.employee_id)?.work_center_id === selectedCenter.id
        || workCenterAssignments.some((assignment) => assignment.employee_id === approval.employee_id && assignment.work_center_id === selectedCenter.id && assignment.starts_on <= approval.compensatory_rest_date! && (!assignment.ends_on || assignment.ends_on >= approval.compensatory_rest_date!));
      if (!assignedToCenter) continue;
      const days = employeeDays.get(approval.employee_id) ?? new Set<string>();
      days.add(approval.compensatory_rest_date!); employeeDays.set(approval.employee_id, days);
    }

    const rows: string[][] = [];
    let ambiguousSchedule = false;
    for (const [id, days] of employeeDays) {
      const employee = employeeById.get(id);
      if (!employee) continue;
      for (const day of [...days].sort()) {
        const shifts = centerJourneys.filter((journey) => journey.employeeId === id && journey.date === day);
        const dayIncidents = centerIncidents.filter((incident) => incident.employee_id === id && incident.incident_date === day);
        const compensatoryRest = approvals.find((approval) => approval.employee_id === id && approval.status === 'approved' && approval.compensation_method === 'rest' && approval.compensatory_rest_date === day);
        const schedule = scheduleFor(id, day, schedules, assignments);
        const ambiguous = !schedule && scheduleOptionCount(id, day, schedules, assignments) > 1;
        if (ambiguous) ambiguousSchedule = true;
        const codes = dayIncidents.map((incident) => incident.incident_type);
        const dayCorrections = (correctionsByDay.get(`${id}:${day}`) ?? []).join(' | ') || 'Sin correcciones';
        const makeRow = (journey?: (typeof centerJourneys)[number]) => {
          const shiftStart = journey?.checkIn ? Date.parse(journey.checkIn) : Number.NaN;
          const shiftEnd = journey?.checkOut ? Date.parse(journey.checkOut) : Number.NaN;
          const shiftEntries = journey ? entries.filter((entry) => {
            const timestamp = Date.parse(entry.timestamp);
            return entry.employee_id === id
              && entry.work_center_id === selectedCenter.id
              && (entry.id === journey.id || (Number.isFinite(shiftStart) && timestamp >= shiftStart && (!Number.isFinite(shiftEnd) || timestamp <= shiftEnd)));
          }) : [];
          const breakSpans = formatBreakSpans(shiftEntries.filter((entry): entry is ClockEntry & { type: 'break_start' | 'break_end' } => entry.type === 'break_start' || entry.type === 'break_end'), timeZone);
          const movements = journey
            ? shiftEntries.filter((entry) => entry.type === 'in' || entry.type === 'out' || entry.type === 'break_start' || entry.type === 'break_end')
            : [];
          const evidence = movements.length
            ? movements.map((entry) => {
              const audit = auditByEntryId.get(entry.id);
              return entry.source === 'whatsapp'
                ? `WhatsApp ${employee.phone}; mensaje ${entry.provider_message_id ?? 'sin ID'}`
                : `Captura manual; ${audit?.actor_name ?? audit?.actor_id ?? entry.recorded_by ?? 'usuario no identificado'}`;
            }).join(' | ')
              : compensatoryRest
                ? `Descanso compensatorio por horas extra del ${compensatoryRest.work_date}; ${formatHours(Number(compensatoryRest.approved_hours))}`
                : dayIncidents.length
              ? dayIncidents.map((incident) => `Incidencia ${incident.source ?? 'sin origen'}${incident.request_message_id ? `; mensaje ${incident.request_message_id}` : ''}`).join(' | ')
              : schedule ? 'Sin registro de asistencia' : 'Descanso programado';
          const incidentTypes = journey?.worked === null && !codes.length ? [...codes, 'missing_check_out'] : codes;
          const incidence = compensatoryRest && !journey ? 'DESCANSO COMPENSATORIO' : attendanceIncidentCode(incidentTypes, Boolean(journey), Boolean(journey?.late), Boolean(schedule || ambiguous));
          const elapsedHours = journey?.worked === null || journey?.worked === undefined
            ? '0 min'
            : formatHours(journey.worked + journey.breakHours);
          const effectiveHours = journey?.worked === null || journey?.worked === undefined
            ? '0 min'
            : formatHours(journey.worked);
          const inEntry = journey ? entryById.get(journey.id) : undefined;
          const outEntry = journey ? shiftEntries.find((entry) => entry.type === 'out' && entry.timestamp === journey.checkOut) : undefined;
          return [
            day,
            employee.name,
            employee.employee_number ?? '',
            employee.curp ?? '',
            employee.role || 'Sin puesto',
            employee.department || 'Sin área',
            formatReportTime(inEntry?.timestamp, timeZone),
            formatReportTime(outEntry?.timestamp, timeZone),
            breakSpans.starts,
            breakSpans.ends,
            journey?.kind ?? scheduledJourneyKind(schedule),
            elapsedHours,
            effectiveHours,
            incidence,
            [journey?.warnings.join('; '), ambiguous ? 'Turno ambiguo; asigna un horario.' : '', compensatoryRest && journey ? 'Tenía descanso compensatorio programado, pero registró asistencia.' : ''].filter(Boolean).join('; ') || 'Sin observaciones',
            evidence,
            dayCorrections,
          ];
        };
        if (shifts.length) {
          for (const journey of shifts) rows.push(makeRow(journey));
        } else {
          rows.push(makeRow());
        }
      }
    }
    return {
      rows: rows.sort((a, b) => a[0].localeCompare(b[0]) || a[2].localeCompare(b[2], 'es-MX') || a[6].localeCompare(b[6])),
      ambiguousSchedule,
    };
  }, [selectedCenter, incidents, startDate, endDate, journeys, entryById, workCenterAssignments, schedules, assignments, employeeById, entries, auditByEntryId, correctionsByDay, approvals, timeZone]);
  const formalDocumentDetails = formalDocument.rows;
  const centerEmployeeIds = new Set(workCenterAssignments.filter((assignment) =>
    assignment.work_center_id === selectedCenter?.id && assignment.starts_on <= endDate && (!assignment.ends_on || assignment.ends_on >= startDate),
  ).map((assignment) => assignment.employee_id));
  for (const incident of incidents) if (incident.work_center_id === selectedCenter?.id) centerEmployeeIds.add(incident.employee_id);
  for (const journey of journeys) if (entryById.get(journey.id)?.work_center_id === selectedCenter?.id && journey.date >= startDate && journey.date <= endDate) centerEmployeeIds.add(journey.employeeId);
  const uncenteredEntries = entries.filter((entry) => !entry.work_center_id && dateAt(entry.timestamp, timeZone) >= startDate && dateAt(entry.timestamp, timeZone) <= endDate);
  const uncenteredIncidents = incidents.filter((incident) => !incident.work_center_id && incident.incident_date >= startDate && incident.incident_date <= endDate);
  const formalExportBlockers = [
    endDate >= today ? 'El periodo debe haber terminado antes de emitir el registro formal.' : '',
    !organizationRecord?.legal_name.trim() ? 'Completa la razón social en Configuración.' : '',
    !isMexicanRfc(organizationRecord?.rfc ?? '') ? 'Completa un RFC válido en Configuración.' : '',
    !organizationRecord?.imss_employer_registration.trim() ? 'Completa el registro patronal ante el IMSS en Configuración.' : '',
    !selectedCenter ? 'Selecciona un centro de trabajo activo.' : '',
    selectedCenter && !selectedCenter.address.trim() ? 'Completa el domicilio del centro de trabajo.' : '',
    formalDocument.ambiguousSchedule ? 'Hay personas con más de un horario posible; asígnales un turno antes de emitir el registro.' : '',
    employees.some((employee) => employee.active && !employee.work_center_id) ? 'Asigna un centro de trabajo a todos los empleados activos.' : '',
    employees.some((employee) => centerEmployeeIds.has(employee.id) && !employee.employee_number?.trim()) ? 'Completa el número de empleado de todas las personas del centro.' : '',
    employees.some((employee) => centerEmployeeIds.has(employee.id) && (!employee.role.trim() || employee.role === 'Equipo')) ? 'Completa el puesto de todas las personas del centro.' : '',
    employees.some((employee) => centerEmployeeIds.has(employee.id) && !isValidCurp(employee.curp ?? '')) ? 'Completa una CURP válida de todas las personas del centro.' : '',
    uncenteredEntries.length ? 'Hay movimientos del periodo sin centro capturado; no se puede certificar a qué centro pertenecen.' : '',
    uncenteredIncidents.length ? 'Hay incidencias del periodo sin centro capturado; no se puede certificar a qué centro pertenecen.' : '',
  ].filter(Boolean);
  const periodEmployeeTotals = summarizeJourneysByEmployee(journeys, startDate, endDate).filter((total) => employeeMatchesFilters(total.employeeId));
  const totalsByEmployee = new Map(periodEmployeeTotals.map((total) => [total.employeeId, total]));
  const reportEmployees = [...new Set([
    ...employees.filter((employee) => employeeMatchesFilters(employee.id) && (employeeId !== 'all' || employee.active)).map((employee) => employee.id),
    ...periodEmployeeTotals.map((total) => total.employeeId),
  ])].map((id) => totalsByEmployee.get(id) ?? {
    employeeId: id, worked: 0, ordinary: 0, overtime: 0, double: 0, triple: 0, shifts: 0, incomplete: 0,
  }).sort((a, b) => (names.get(a.employeeId) ?? '').localeCompare(names.get(b.employeeId) ?? '', 'es-MX'));
  const departmentTotals = summarizeByDepartment(reportEmployees, departmentByEmployee);
  const periodTotals = reportEmployees.reduce((total, employee) => ({
    worked: total.worked + employee.worked,
    ordinary: total.ordinary + employee.ordinary,
    overtime: total.overtime + employee.overtime,
    double: total.double + employee.double,
    triple: total.triple + employee.triple,
    shifts: total.shifts + employee.shifts,
    incomplete: total.incomplete + employee.incomplete,
  }), { worked: 0, ordinary: 0, overtime: 0, double: 0, triple: 0, shifts: 0, incomplete: 0 });
  const payrollIncidents = incidents
    .filter((incident) => employeeMatchesFilters(incident.employee_id))
    .map((incident) => ({ incident, catalog: INCIDENT_CATALOG_BY_CODE[incident.incident_type as CatalogIncidentCode] }))
    .filter((row): row is { incident: AttendanceIncident; catalog: IncidentCatalogEntry } => Boolean(row.catalog))
    .sort((a, b) => a.incident.incident_date.localeCompare(b.incident.incident_date) || (names.get(a.incident.employee_id) ?? '').localeCompare(names.get(b.incident.employee_id) ?? '', 'es-MX'));
  const payrollIncidentTotals = payrollIncidents.reduce((totals, { incident, catalog }) => {
    totals[catalog.code] = (totals[catalog.code] ?? 0) + Number(incident.quantity ?? 1);
    return totals;
  }, {} as Partial<Record<CatalogIncidentCode, number>>);
  const payrollIncidentSummary = INCIDENT_CATALOG
    .filter((catalog) => payrollIncidentTotals[catalog.code] !== undefined)
    .map((catalog) => ({ catalog, quantity: payrollIncidentTotals[catalog.code] ?? 0 }));
  const byDay = [...new Set(visible.map((j) => `${j.employeeId}:${j.date}`))].map((key) => {
    const rows = visible.filter((j) => `${j.employeeId}:${j.date}` === key);
    const first = rows[0];
    return { key, employeeId: first.employeeId, date: first.date, worked: rows.reduce((s,j) => s + (j.worked ?? 0),0), overtime: rows.reduce((s,j) => s+j.overtime,0), double: rows.reduce((s,j) => s+j.double,0), triple: rows.reduce((s,j) => s+j.triple,0), complete: rows.every((j) => j.worked !== null), approval: approvals.find((a) => a.employee_id === first.employeeId && a.work_date === first.date) };
  });
  const extra = byDay.filter((j) => j.overtime > 0 && (statusFilter === 'all' || (j.approval?.status ?? 'pending') === statusFilter));
  async function review(day: (typeof byDay)[number], action: 'approve' | 'reject' | 'reopen') {
    setBusy(day.key); setError('');
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error('Inicia sesión de nuevo.');
      const hours = Number(drafts[day.key] ?? day.overtime.toFixed(2));
      if (action === 'approve' && (!day.complete || !Number.isFinite(hours) || hours <= 0 || hours > day.overtime + .005)) throw new Error('Corrige la jornada incompleta y elige horas que no superen las calculadas.');
      const method=compensationMethods[day.key]??'payment';const restDate=restDates[day.key]||null;
      if(action==='approve'&&method==='rest'&&(!restDate||restDate<=day.date))throw new Error('Elige una fecha posterior para el descanso compensatorio.');
      const result=await supabase.rpc('review_overtime',{target_employee:day.employeeId,target_date:day.date,answer:action==='reopen'?'pending':action==='approve'?'approved':'rejected',hours:action==='approve'?hours:day.overtime,expected_revision:revision,requested_compensation:method,rest_date:method==='rest'?restDate:null});
      if (result.error) throw result.error;
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : (e as {message?:string}).message ?? 'No se pudo guardar.'); }
    setBusy('');
  }
  const formatPeriodDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('es-MX',{day:'2-digit',month:'short',year:'numeric',timeZone});
  const periodInProgress = periodMode !== 'custom' && endDate > today;
  function choosePeriod(mode: ReportPeriodMode | 'custom') {
    setPeriodMode(mode);
    if (mode === 'custom') {
      if (endDate > today) setEndDate(today);
      return;
    }
    const anchor = periodMode === 'custom' ? startDate : periodAnchor;
    if (!anchor) return;
    setPeriodAnchor(anchor);
    const period = reportPeriod(mode, anchor);
    setStartDate(period.startDate);
    setEndDate(period.endDate);
  }
  function changePeriodAnchor(anchorDate: string) {
    if (!anchorDate) return;
    setPeriodAnchor(anchorDate);
    if (periodMode !== 'custom') {
      const period = reportPeriod(periodMode, anchorDate);
      setStartDate(period.startDate);
      setEndDate(period.endDate);
    }
  }
  // Datos de la empresa al inicio de cada fila de los reportes internos,
  // para que el archivo se entienda solo y se pueda filtrar. Si aún no están
  // capturados en Configuración, las columnas van vacías: estos reportes no
  // se bloquean (el que sí bloquea es el registro formal por centro).
  const companyColumns = ['Empresa', 'RFC', 'Registro patronal'];
  const companyValues = [organizationRecord?.legal_name ?? '', organizationRecord?.rfc ?? '', organizationRecord?.imss_employer_registration ?? ''];
  function exportCsv() {
    if (periodMode === 'day') {
      const rows = [
        [...companyColumns, 'Departamento','Colaborador','Entrada y salida','Horas','Descanso','Observaciones'],
        ...dailyRows.map(({ journey, employee, interval, hours, rest }) => [...companyValues, departmentByEmployee.get(journey.employeeId) ?? 'Sin departamento', employee, interval, hours, rest, journey.warnings.join('; ')]),
      ];
      downloadCsv(rows, `reporte-diario-${startDate}.csv`);
      return;
    }
    const rows = [[...companyColumns,'Fecha','Departamento','Empleado','CURP','Entrada','Salida','Pausas no computables','Horas efectivas','Ordinarias','Extra doble','Extra triple','Jornada','Observaciones'],...visible.map((j) => [...companyValues,j.date,departmentByEmployee.get(j.employeeId) ?? 'Sin departamento',names.get(j.employeeId),employeeById.get(j.employeeId)?.curp ?? '',time(j.checkIn),time(j.checkOut),formatHours(j.breakHours),j.worked === null ? '' : formatHours(j.worked),formatHours(j.ordinary),formatHours(j.double),formatHours(j.triple),j.kind,j.warnings.join('; ')])];
    downloadCsv(rows, `jornadas-detalle-${startDate}-${endDate}.csv`);
  }
  function exportSummaryCsv() {
    const periodLabel = periodMode === 'day' ? 'Reporte diario' : periodMode === 'week' ? 'Semana lunes a domingo' : periodMode === 'fortnight' ? 'Quincena calendario' : 'Rango personalizado';
    const rows = [
      [...companyColumns, 'Periodo', 'Desde', 'Hasta', 'Departamento', 'Empleado', 'CURP', 'Horas trabajadas', 'Ordinarias', 'Horas extras', 'Extra doble', 'Extra triple', 'Jornadas completas', 'Jornadas incompletas'],
      ...reportEmployees.map((employee) => [...companyValues, periodLabel, startDate, endDate, departmentByEmployee.get(employee.employeeId) ?? 'Sin departamento', names.get(employee.employeeId) ?? 'Empleado', employeeById.get(employee.employeeId)?.curp ?? '', formatHours(employee.worked), formatHours(employee.ordinary), formatHours(employee.overtime), formatHours(employee.double), formatHours(employee.triple), String(employee.shifts), String(employee.incomplete)]),
      [...companyValues, periodLabel, startDate, endDate, department === 'all' ? 'Todos los departamentos' : department, 'TOTAL', '', formatHours(periodTotals.worked), formatHours(periodTotals.ordinary), formatHours(periodTotals.overtime), formatHours(periodTotals.double), formatHours(periodTotals.triple), String(periodTotals.shifts), String(periodTotals.incomplete)],
    ];
    downloadCsv(rows, `jornadas-resumen-${startDate}-${endDate}.csv`);
  }
  function exportPayrollIncidentsCsv() {
    const rows = [
      [...companyColumns, 'Fecha', 'Departamento', 'Empleado', 'CURP', 'Mnemónico', 'Incidencia', 'Cantidad', 'Unidad', 'Estado de revisión', 'Tipo IMSS (referencia)', 'Porcentaje sueldo (referencia)', 'Descuenta séptimos (referencia)', 'Descripción'],
      ...payrollIncidents.map(({ incident, catalog }) => [
        ...companyValues,
        incident.incident_date, departmentByEmployee.get(incident.employee_id) ?? 'Sin departamento', names.get(incident.employee_id) ?? 'Empleado', employeeById.get(incident.employee_id)?.curp ?? '', catalog.code,
        catalog.description, Number(incident.quantity ?? 1), catalog.unit,
        incident.status === 'open' ? 'Pendiente' : incident.status === 'excused' ? 'Justificada' : 'Resuelta',
        catalog.imssType ?? '', catalog.salaryPercent, catalog.deductsSeventhDay ? 'Sí' : 'No', incident.resolution_note ?? '',
      ]),
    ];
    downloadCsv(rows, `incidencias-prenomina-${startDate}-${endDate}.csv`);
  }
  async function assignCenterToUncenteredEntries() {
    if (!selectedCenter || !uncenteredEntries.length || centerAssignReason.trim().length < 5) return;
    setCenterAssigning(true); setError('');
    try {
      // No se edita el movimiento original (es inmutable): se anexa una
      // corrección idéntica en tipo y hora, ya con centro, autor y motivo.
      const rows = uncenteredEntries.map((entry) => ({
        organization_id: organizationId,
        employee_id: entry.employee_id,
        type: entry.type,
        timestamp: entry.timestamp,
        source: 'manual',
        work_center_id: selectedCenter.id,
        raw_message: entry.raw_message,
        correction_of_entry_id: entry.id,
        correction_note: `Asignación histórica de centro de trabajo (${selectedCenter.name}). Motivo: ${centerAssignReason.trim()}`,
        correction_action: 'replace',
        break_paid: entry.break_paid ?? true,
        is_demo: false,
      }));
      const result = await supabase.from('clock_entries').insert(rows);
      if (result.error) throw new Error(result.error.message);
      setCenterAssignReason('');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo asignar el centro.'); }
    finally { setCenterAssigning(false); }
  }
  function exportAttendanceDocument(format: 'csv' | 'json' | 'pdf' = 'csv') {
    if (formalExportBlockers.length || !selectedCenter || !organizationRecord) {
      setError(formalExportBlockers.join(' ') || 'Completa los datos del patrón y del centro antes de exportar.');
      return;
    }
    const header = {
      legalName: organizationRecord.legal_name,
      rfc: organizationRecord.rfc,
      imssEmployerRegistration: organizationRecord.imss_employer_registration,
      workCenterName: selectedCenter.name,
      workCenterAddress: selectedCenter.address,
      startDate,
      endDate,
    };
    const centerSlug = selectedCenter.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const baseName = `registro-asistencia-${centerSlug}-${startDate}-${endDate}`;
    if (format === 'json') {
      downloadBlob(new Blob([serializeAttendanceDocumentJson(header, formalDocumentDetails)], { type: 'application/json;charset=utf-8' }), `${baseName}.json`);
    } else if (format === 'pdf') {
      downloadBlob(new Blob([buildAttendanceDocumentPdf(header, formalDocumentDetails) as BlobPart], { type: 'application/pdf' }), `${baseName}.pdf`);
    } else {
      downloadCsv(buildAttendanceDocumentRows(header, formalDocumentDetails), `${baseName}.csv`);
    }
  }
  function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link=document.createElement('a'); link.href=url; link.download=filename; link.click(); URL.revokeObjectURL(url);
  }
  function downloadCsv(rows: unknown[][], filename: string) {
    downloadBlob(new Blob(['\ufeff'+rows.map((row) => row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}), filename);
  }
  return <div className="space-y-6">
    <header><h1 className="font-bold text-gray-900">{showOvertime ? 'Horas extras' : 'Reportes de jornada'}</h1><div className="mt-3 flex flex-wrap gap-2">{([['Reportes', false], ['Horas extras', true]] as const).map(([label, value]) => <button key={label} type="button" aria-pressed={showOvertime === value} onClick={() => setShowOvertime(value)} className={`rounded-full px-4 py-2 text-sm font-semibold ${showOvertime === value ? 'bg-teal-700 text-white' : 'bg-gray-100 text-gray-600'}`}>{label}</button>)}</div><p className="mt-2 text-sm leading-6 text-gray-500">Consulta registros y horas por tramo. El reporte diario separa cada entrada-salida y muestra el descanso aparte; las semanas van de lunes a domingo y las quincenas, del 1 al 15 y del 16 al último día del mes. · {timeZone === 'America/Mexico_City' ? 'Ciudad de México' : timeZone}.</p></header>
    <div className="report-controls flex flex-wrap items-end gap-3"><label className="text-sm text-gray-600">Periodo<select aria-label="Periodo del reporte" value={periodMode} onChange={(event) => choosePeriod(event.target.value as ReportPeriodMode | 'custom')} className="mt-1 block rounded-xl border border-gray-200 bg-white px-3 py-2"><option value="day">Diario</option><option value="week">Semanal · lunes a domingo</option><option value="fortnight">Quincenal · 1–15 / 16–fin de mes</option><option value="custom">Rango personalizado</option></select></label>{periodMode === 'custom' ? ([['Desde',startDate,setStartDate],['Hasta',endDate,setEndDate]] as const).map(([label,value,setter]) => <label key={label} className="text-sm text-gray-600">{label}<input type="date" value={value} max={today} onChange={(e) => setter(e.target.value)} className="ml-2 rounded-xl border border-gray-200 bg-white px-3 py-2" /></label>) : <><label className="text-sm text-gray-600">{periodMode === 'day' ? 'Fecha del reporte' : 'Fecha dentro del periodo'}<input type="date" value={periodAnchor} max={today} onChange={(event) => changePeriodAnchor(event.target.value)} className="ml-2 rounded-xl border border-gray-200 bg-white px-3 py-2" /></label>{periodMode !== 'day' && <p className="pb-2 text-sm font-medium text-gray-700">{formatPeriodDate(startDate)} – {formatPeriodDate(endDate)}{periodInProgress ? ' · acumulado hasta hoy' : ''}</p>}</>}<select aria-label="Empleado" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"><option value="all">Todos los empleados</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select><select aria-label="Departamento" value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"><option value="all">Todos los departamentos</option>{departmentOptions.map((option) => <option key={option} value={option}>{option}</option>)}</select><button onClick={() => void load()} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm">Actualizar</button>{!showOvertime && <><button onClick={exportSummaryCsv} disabled={loading || !!error} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Exportar resumen CSV</button><button onClick={exportPayrollIncidentsCsv} disabled={loading || !!error} className="rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Incidencias para prenómina CSV</button><button onClick={exportCsv} disabled={loading || !!error} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm disabled:opacity-50">Exportar detalle CSV</button></>}</div>
    {!showOvertime && <section className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4">
      <label className="text-sm text-gray-600">Centro del registro
        <select aria-label="Centro del registro de asistencia" value={workCenterId} onChange={(event) => setWorkCenterId(event.target.value)} className="mt-1 block rounded-xl border border-gray-200 bg-white px-3 py-2">
          <option value="">Selecciona un centro</option>
          {workCenters.filter((center) => center.active).map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}
        </select>
      </label>
      <button onClick={() => exportAttendanceDocument('csv')} disabled={loading || !!error || formalExportBlockers.length > 0} className="rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Exportar registro por centro CSV</button>
      <button onClick={() => exportAttendanceDocument('json')} disabled={loading || !!error || formalExportBlockers.length > 0} className="rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Exportar registro por centro JSON</button>
      <button onClick={() => exportAttendanceDocument('pdf')} disabled={loading || !!error || formalExportBlockers.length > 0} className="rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Exportar registro por centro PDF</button>
      {formalExportBlockers.length > 0 && <p className="basis-full text-sm text-amber-800">Para habilitar el registro: {formalExportBlockers.join(' ')}</p>}
      {(uncenteredEntries.length > 0 || uncenteredIncidents.length > 0) && <div className="basis-full rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h2 className="text-sm font-bold text-amber-900">Movimientos e incidencias sin centro en este periodo</h2>
        {uncenteredEntries.length > 0 && <>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">
            {uncenteredEntries.map((entry) => <li key={entry.id}>{names.get(entry.employee_id) ?? 'Empleado'} · {{ in: 'Entrada', out: 'Salida', break_start: 'Inicio de pausa', break_end: 'Fin de pausa' }[entry.type]} · {new Date(entry.timestamp).toLocaleString('es-MX', { timeZone })} · sin centro</li>)}
          </ul>
          <p className="mt-2 text-xs text-amber-800">Elige arriba el centro correcto, escribe el motivo y asigna. No se borra ni se edita el movimiento original: se guarda una corrección trazable con tu usuario y el motivo.</p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="text-sm text-amber-900">Motivo de la asignación
              <input aria-label="Motivo de la asignación de centro" value={centerAssignReason} onChange={(event) => setCenterAssignReason(event.target.value)} maxLength={500} placeholder="Ej. Confirmado con la bitácora del centro" className="mt-1 block w-80 max-w-full rounded-xl border border-amber-300 bg-white px-3 py-2" />
            </label>
            <button onClick={() => void assignCenterToUncenteredEntries()} disabled={centerAssigning || !selectedCenter || centerAssignReason.trim().length < 5} className="rounded-xl bg-amber-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{centerAssigning ? 'Asignando…' : `Asignar ${selectedCenter ? selectedCenter.name : 'el centro elegido'} a ${uncenteredEntries.length} movimiento(s)`}</button>
          </div>
        </>}
        {uncenteredIncidents.length > 0 && <p className="mt-3 text-sm text-amber-900">Hay {uncenteredIncidents.length} incidencia(s) sin centro en este periodo: se asignan en la pantalla <strong>Incidencias</strong>, en la sección de revisión de centro, con su motivo.</p>}
      </div>}
      <p className="basis-full text-xs text-gray-500">La evidencia muestra el origen y el identificador del movimiento. No representa una firma electrónica certificada.</p>
    </section>}
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>}
    {loading ? <p role="status" className="p-10 text-center text-gray-500">Cargando jornadas…</p> : error ? null : <>
    <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-700">{!showOvertime && periodMode === 'day' ? 'En el reporte diario, Horas es el tiempo transcurrido entre entrada y salida; el descanso se muestra aparte.' : `Límite semanal ordinario: ${weeklyLimit(Number(endDate.slice(0,4)))} h en ${endDate.slice(0,4)}. Diurna: 8 h; nocturna: 7 h; mixta: 7.5 h. No se descuentan comidas previstas: solo pausas registradas como no computables. Los minutos extra no se eliminan por tolerancia.`}</p>
    {showOvertime ? <><div className="flex flex-wrap justify-between gap-3"><div className="flex flex-wrap gap-2">{([['pending','Pendientes'],['approved','Aprobadas'],['rejected','Rechazadas'],['all','Todas']] as const).map(([id,label]) => <button key={id} aria-pressed={statusFilter===id} onClick={() => setStatusFilter(id)} className={`rounded-full px-4 py-2 text-sm font-semibold ${statusFilter===id?'bg-white shadow-sm':'bg-gray-100 text-gray-500'}`}>{label}</button>)}</div><p className="text-sm text-gray-500">Total en vista: {formatHours(extra.reduce((s,j)=>s+j.overtime,0))}</p></div><div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr>{['Fecha','Empleado','Trabajadas','Extra calculada','Doble / triple','Revisión','Acción'].map((h)=><th key={h} className="px-4 py-4">{h}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{extra.map((day)=><tr key={day.key}><td className="px-4 py-4">{formatDate(day.date)}</td><td className="px-4 py-4 font-semibold">{names.get(day.employeeId)}</td><td className="px-4 py-4">{formatHours(day.worked)}</td><td className="px-4 py-4">{formatHours(day.overtime)}</td><td className="px-4 py-4">{formatHours(day.double)} / {formatHours(day.triple)}</td><td className="px-4 py-4">{day.approval ? <>{day.approval.status==='approved'?'Aprobadas':'Rechazadas'}: {formatHours(Number(day.approval.approved_hours))} · {day.approval.compensation_method==='rest' ? `Descanso ${day.approval.compensatory_rest_date ?? ''}` : 'Pago'}</> : <div className="flex min-w-52 flex-col gap-2"><input aria-label={`Horas a aprobar de ${names.get(day.employeeId)} ${day.date}`} type="number" min="0.01" step="0.01" max={day.overtime.toFixed(2)} value={drafts[day.key] ?? day.overtime.toFixed(2)} onChange={(e)=>setDrafts({...drafts,[day.key]:e.target.value})} className="w-24 rounded-xl border border-gray-200 px-3 py-2" /><select aria-label={`Compensación de ${names.get(day.employeeId)} ${day.date}`} value={compensationMethods[day.key]??'payment'} onChange={(e)=>setCompensationMethods({...compensationMethods,[day.key]:e.target.value as 'payment'|'rest'})} className="rounded-xl border border-gray-200 px-3 py-2"><option value="payment">Compensar en pago</option><option value="rest">Compensar con descanso</option></select>{(compensationMethods[day.key]??'payment')==='rest'&&<input aria-label={`Fecha del descanso de ${names.get(day.employeeId)} ${day.date}`} type="date" min={offsetDate(day.date,1)} value={restDates[day.key]??''} onChange={(e)=>setRestDates({...restDates,[day.key]:e.target.value})} className="rounded-xl border border-gray-200 px-3 py-2" />}</div>}</td><td className="px-4 py-4"><div className="flex gap-3">{day.approval ? <button disabled={busy===day.key} onClick={()=>void review(day,'reopen')} className="text-teal-700">Reabrir</button> : <><button disabled={busy===day.key || !day.complete} onClick={()=>void review(day,'approve')} className="font-semibold text-teal-700">Aprobar</button><button disabled={busy===day.key} onClick={()=>void review(day,'reject')} className="font-semibold text-red-700">Rechazar</button></>}</div></td></tr>)}</tbody></table>{!extra.length&&<p className="p-10 text-center text-gray-500">No hay horas extras en esta vista.</p>}</div></> : <>
    {periodMode === 'day' ? <section aria-labelledby="daily-report-title" className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
      <div className="p-5"><h2 id="daily-report-title" className="text-lg font-bold text-gray-900">Reporte diario · {formatPeriodDate(startDate)}</h2><p className="mt-1 text-sm text-gray-500">Cada tramo entre una entrada y su salida aparece en una fila. Descanso muestra pausas registradas como no computables.</p></div>
      <table className="w-full min-w-[620px] text-left text-sm"><thead className="bg-gray-50 text-xs text-gray-500"><tr>{['Colaborador','Entrada y salida','Horas','Descanso'].map((heading)=><th key={heading} scope="col" className="px-4 py-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{dailyRows.map(({ journey, employee, interval, hours, rest })=><tr key={journey.id}><th scope="row" className="px-4 py-4 font-semibold text-gray-900">{employee}</th><td className="px-4 py-4">{interval}{journey.warnings.map((warning)=><p key={warning} className="mt-1 text-xs text-amber-700">{warning}</p>)}</td><td className="px-4 py-4">{hours}</td><td className="px-4 py-4">{rest}</td></tr>)}</tbody></table>
      {!dailyRows.length&&<p className="p-8 text-center text-sm text-gray-500">No hay registros reales en esta fecha.</p>}
    </section> : <>
    <section aria-labelledby="employee-hours-title" className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
      <div className="p-5"><h2 id="employee-hours-title" className="text-lg font-bold text-gray-900">Horas trabajadas por empleado</h2><p className="mt-1 text-sm text-gray-500">{formatPeriodDate(startDate)} – {formatPeriodDate(endDate)}{periodInProgress ? ' · acumulado hasta hoy' : ''} · se asignan al día trabajado, incluso al cruzar medianoche; las jornadas incompletas no se suman.</p></div>
      <table className="w-full min-w-[950px] text-left text-sm"><thead className="bg-gray-50 text-xs text-gray-500"><tr>{['Empleado','Departamento','Horas trabajadas','Ordinarias','Extras','Jornadas completas','Jornadas incompletas'].map((heading)=><th key={heading} scope="col" className="px-4 py-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{reportEmployees.map((employee)=><tr key={employee.employeeId}><th scope="row" className="px-4 py-4 font-semibold text-gray-900">{names.get(employee.employeeId) ?? 'Empleado'}</th><td className="px-4 py-4">{departmentByEmployee.get(employee.employeeId) ?? 'Sin departamento'}</td><td className="px-4 py-4 font-bold text-gray-900">{formatHours(employee.worked)}</td><td className="px-4 py-4">{formatHours(employee.ordinary)}</td><td className="px-4 py-4">{formatHours(employee.overtime)} <span className="text-xs text-gray-500">({formatHours(employee.double)} dobles · {formatHours(employee.triple)} triples)</span></td><td className="px-4 py-4">{employee.shifts}</td><td className="px-4 py-4">{employee.incomplete ? <span className="font-semibold text-amber-700">{employee.incomplete} por completar</span> : '0'}</td></tr>)}</tbody><tfoot className="border-t-2 border-gray-200 bg-gray-50 font-bold text-gray-900"><tr><th scope="row" className="px-4 py-4">Total</th><td className="px-4 py-4">{department === 'all' ? 'Todos los departamentos' : department}</td><td className="px-4 py-4">{formatHours(periodTotals.worked)}</td><td className="px-4 py-4">{formatHours(periodTotals.ordinary)}</td><td className="px-4 py-4">{formatHours(periodTotals.overtime)} <span className="text-xs font-normal text-gray-500">({formatHours(periodTotals.double)} dobles · {formatHours(periodTotals.triple)} triples)</span></td><td className="px-4 py-4">{periodTotals.shifts}</td><td className="px-4 py-4">{periodTotals.incomplete ? `${periodTotals.incomplete} por completar` : '0'}</td></tr></tfoot></table>
      {!reportEmployees.length && <p className="p-8 text-center text-sm text-gray-500">No hay empleados ni jornadas en este periodo.</p>}
    </section>
    <section aria-labelledby="department-hours-title" className="overflow-x-auto rounded-2xl border border-gray-200 bg-white"><div className="p-5"><h2 id="department-hours-title" className="text-lg font-bold text-gray-900">Resumen por departamento</h2><p className="mt-1 text-sm text-gray-500">Totales del mismo periodo y filtros seleccionados.</p></div><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-gray-50 text-xs text-gray-500"><tr>{['Departamento','Empleados','Horas trabajadas','Ordinarias','Extras','Jornadas completas','Jornadas incompletas'].map((heading)=><th key={heading} scope="col" className="px-4 py-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{departmentTotals.map((total)=><tr key={total.department}><th scope="row" className="px-4 py-4 font-semibold">{total.department}</th><td className="px-4 py-4">{total.employees}</td><td className="px-4 py-4 font-bold">{formatHours(total.worked)}</td><td className="px-4 py-4">{formatHours(total.ordinary)}</td><td className="px-4 py-4">{formatHours(total.overtime)} ({formatHours(total.double)} dobles · {formatHours(total.triple)} triples)</td><td className="px-4 py-4">{total.shifts}</td><td className="px-4 py-4">{total.incomplete}</td></tr>)}</tbody></table>{!departmentTotals.length && <p className="p-5 text-sm text-gray-500">No hay departamentos con datos para estos filtros.</p>}</section>
    <p className="text-sm text-gray-600">“Horas trabajadas” suma únicamente jornadas completas. Una jornada abierta o con movimientos pendientes aparece como incompleta y se suma cuando se completa o corrige. El detalle siguiente agrupa cada jornada por su fecha de entrada.</p>
    <div className="grid gap-4 sm:grid-cols-3">{[['Horas efectivas',formatHours(periodTotals.worked)],['Horas ordinarias',formatHours(periodTotals.ordinary)],['Horas extras',formatHours(periodTotals.overtime)]].map(([label,value])=><article key={label} className="rounded-2xl border border-gray-100 bg-white p-5"><h2 className="text-sm text-gray-500">{label}</h2><p className="mt-2 text-2xl font-bold">{value}</p></article>)}</div>
    <section aria-labelledby="payroll-incident-summary" className="overflow-x-auto rounded-2xl border border-indigo-100 bg-white"><div className="flex flex-wrap items-start justify-between gap-3 p-5"><div><h2 id="payroll-incident-summary" className="text-lg font-bold text-gray-900">Incidencias capturadas para prenómina</h2><p className="mt-1 max-w-3xl text-sm text-gray-600">Totales por mnemónico del periodo. Incluye incidencias pendientes y revisadas; confirma su estado en el CSV antes de procesar la nómina.</p></div><span className="rounded-full bg-indigo-50 px-3 py-1 text-sm font-semibold text-indigo-900">{payrollIncidents.length} registros</span></div>{payrollIncidentSummary.length ? <table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-indigo-50 text-xs text-indigo-950"><tr>{['Código','Incidencia','Cantidad total','Unidad','Tipo IMSS (ref.)','Sueldo (ref.)','Séptimos (ref.)'].map((heading)=><th key={heading} className="px-4 py-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{payrollIncidentSummary.map(({catalog,quantity})=><tr key={catalog.code}><th scope="row" className="px-4 py-3 font-semibold">{catalog.code}</th><td className="px-4 py-3">{catalog.description}</td><td className="px-4 py-3 font-bold">{quantity}</td><td className="px-4 py-3">{catalog.unit}</td><td className="px-4 py-3">{catalog.imssType ?? '—'}</td><td className="px-4 py-3">{catalog.salaryPercent}%</td><td className="px-4 py-3">{catalog.deductsSeventhDay ? 'Sí' : 'No'}</td></tr>)}</tbody></table> : <p className="px-5 pb-5 text-sm text-gray-500">No hay tipos del catálogo en este periodo y filtro.</p>}</section>
    <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white"><table className="w-full min-w-[1000px] text-left text-sm"><thead className="bg-gray-50 text-xs text-gray-500"><tr>{['Fecha','Empleado','Entrada','Salida','Pausas descontadas','Efectivas','Ordinarias','Extra doble','Extra triple','Jornada / observaciones'].map((h)=><th key={h} className="px-4 py-4">{h}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{visible.map((j)=><tr key={j.id}><td className="px-4 py-4">{formatDate(j.date)}</td><td className="px-4 py-4 font-semibold">{names.get(j.employeeId)}</td><td className="px-4 py-4">{time(j.checkIn)}</td><td className="px-4 py-4">{time(j.checkOut)}</td><td className="px-4 py-4">{formatHours(j.breakHours)}</td><td className="px-4 py-4">{j.worked===null?'Pendiente':formatHours(j.worked)}</td><td className="px-4 py-4">{formatHours(j.ordinary)}</td><td className="px-4 py-4">{formatHours(j.double)}</td><td className="px-4 py-4">{formatHours(j.triple)}</td><td className="px-4 py-4"><span className="capitalize">{j.kind}</span>{j.warnings.map((w)=><p key={w} className="mt-1 text-xs text-amber-700">{w}</p>)}</td></tr>)}</tbody></table>{!visible.length&&<p className="p-10 text-center text-gray-500">No hay registros reales en este periodo.</p>}</div>
    </>}
    {employeeId!=='all'&&<JourneyReviewPanel key={`${employeeId}:${endDate}`} employeeId={employeeId} date={endDate} />}
    <p className="text-xs text-gray-500">Los reportes contienen únicamente datos reales. No se calcula ISR, IMSS, subsidio ni nómina fiscal. La aprobación administrativa no elimina tiempo trabajado.</p>
    </>}
    </>}
  </div>;
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, type ClockEntry, type Employee } from '@/lib/supabase';
import { calculateJourneys, dateAt, offsetDate, weekStart, weeklyLimit, type Schedule, type Assignment } from '@/lib/jornada';
import { allRows } from '@/lib/query';
import { formatDate, formatHours, zonedDateTime } from '@/lib/utils';
import JourneyReviewPanel from '@/views/JourneyReviewPanel';

type Approval = { organization_id: string; employee_id: string; work_date: string; approved_hours: number; status: 'approved' | 'rejected' };
const csvCell = (value: unknown) => `"${String(value ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`;
export default function ReportsView({ organizationId, timeZone, overtimeOnly = false }: { organizationId: string; timeZone: string; overtimeOnly?: boolean }) {
  const today = dateAt(new Date(), timeZone);
  const [startDate, setStartDate] = useState(() => offsetDate(today, -6));
  const [endDate, setEndDate] = useState(today);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [entries, setEntries] = useState<ClockEntry[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [employeeId, setEmployeeId] = useState('all');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [revision,setRevision]=useState('0');
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    setLoading(true); setError('');
    try {
      if (!startDate || !endDate || startDate > endDate || endDate > dateAt(new Date(), timeZone) || Date.parse(endDate) - Date.parse(startDate) > 366 * 86_400_000) throw new Error('Selecciona un periodo válido de hasta un año.');
      const before=await supabase.rpc('journey_revision',{target_org:organizationId});
      if(before.error)throw new Error(before.error.message);
      const from = zonedDateTime(offsetDate(weekStart(startDate), -1), '00:00', timeZone).toISOString();
      const until = zonedDateTime(offsetDate(endDate, 2), '00:00', timeZone).toISOString();
      const [people, punches, versions, shifts, reviews] = await Promise.all([
        allRows<Employee>((a,b) => supabase.from('employees').select('*').eq('organization_id',organizationId).order('id').range(a,b)),
        allRows<ClockEntry>((a,b) => supabase.from('effective_clock_entries').select('*').eq('organization_id',organizationId).eq('is_demo',false).gte('timestamp',from).lt('timestamp',until).order('timestamp').order('id').range(a,b)),
        allRows<{ snapshot: Schedule; effective_from: string; captured_at: string }>((a,b) => supabase.from('schedule_versions').select('snapshot,effective_from,captured_at').eq('organization_id',organizationId).lte('effective_from',endDate).order('id').range(a,b)),
        allRows<Assignment>((a,b) => supabase.from('employee_schedule_assignments').select('*').eq('organization_id',organizationId).order('id').range(a,b)),
        allRows<Approval>((a,b) => supabase.from('overtime_approvals').select('*').eq('organization_id',organizationId).gte('work_date',weekStart(startDate)).lte('work_date',endDate).order('id').range(a,b)),
      ]);
      const after=await supabase.rpc('journey_revision',{target_org:organizationId});
      if(after.error)throw new Error(after.error.message);
      if(before.data!==after.data)throw new Error('Los datos cambiaron durante la consulta. Pulsa Actualizar.');
      if (current !== request.current) return;
      setRevision(after.data as string);
      setEmployees(people); setEntries(punches); setSchedules(versions.map((v) => ({ ...v.snapshot, effective_from: v.effective_from, captured_at: v.captured_at }))); setAssignments(shifts); setApprovals(reviews);
    } catch (e) { if (current === request.current) setError(e instanceof Error ? e.message : 'No se pudo cargar el reporte.'); }
    finally { if (current === request.current) setLoading(false); }
  },[organizationId,timeZone,startDate,endDate]);
  useEffect(() => { void load(); return () => { request.current += 1; }; },[load]);
  const journeys = useMemo(() => calculateJourneys(entries,schedules,assignments,timeZone),[entries,schedules,assignments,timeZone]);
  const visible = journeys.filter((j) => j.date >= startDate && j.date <= endDate && (employeeId === 'all' || j.employeeId === employeeId));
  const names = new Map(employees.map((e) => [e.id,e.name]));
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
      const result=await supabase.rpc('review_overtime',{target_employee:day.employeeId,target_date:day.date,answer:action==='reopen'?'pending':action==='approve'?'approved':'rejected',hours:action==='approve'?hours:day.overtime,expected_revision:revision});
      if (result.error) throw result.error;
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : (e as {message?:string}).message ?? 'No se pudo guardar.'); }
    setBusy('');
  }
  const time = (value: string) => value ? new Date(value).toLocaleTimeString('es-MX',{timeZone,hour:'2-digit',minute:'2-digit'}) : '—';
  function exportCsv() {
    const rows = [['Fecha','Empleado','Entrada','Salida','Pausas no computables','Horas efectivas','Ordinarias','Extra doble','Extra triple','Jornada','Observaciones'],...visible.map((j) => [j.date,names.get(j.employeeId),time(j.checkIn),time(j.checkOut),j.breakHours.toFixed(2),j.worked?.toFixed(2) ?? '',j.ordinary.toFixed(2),j.double.toFixed(2),j.triple.toFixed(2),j.kind,j.warnings.join('; ')])];
    const url = URL.createObjectURL(new Blob(['\ufeff'+rows.map((r) => r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a'); link.href=url; link.download=`jornadas-${startDate}-${endDate}.csv`; link.click(); URL.revokeObjectURL(url);
  }
  return <div className="space-y-6">
    <header><h1 className="font-bold text-gray-900">{overtimeOnly ? 'Horas extras' : 'Reportes de jornada'}</h1><p className="mt-2 text-sm leading-6 text-gray-500">Tiempo real registrado, pausas y límites diarios y semanales. Semana de lunes a domingo · {timeZone}. Las horas trabajadas se conservan aunque una autorización sea rechazada.</p></header>
    <div className="flex flex-wrap items-end gap-3">{([['Desde',startDate,setStartDate],['Hasta',endDate,setEndDate]] as const).map(([label,value,setter]) => <label key={label} className="text-sm text-gray-600">{label}<input type="date" value={value} max={today} onChange={(e) => setter(e.target.value)} className="ml-2 rounded-xl border border-gray-200 bg-white px-3 py-2" /></label>)}<select aria-label="Empleado" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"><option value="all">Todos los empleados</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select><button onClick={() => void load()} className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm">Actualizar</button>{!overtimeOnly && <button onClick={exportCsv} disabled={loading || !!error} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Exportar CSV</button>}</div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>}
    {loading ? <p role="status" className="p-10 text-center text-gray-500">Cargando jornadas…</p> : error ? null : <>
    <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-700">Límite semanal ordinario: {weeklyLimit(Number(endDate.slice(0,4)))} h en {endDate.slice(0,4)}. Diurna: 8 h; nocturna: 7 h; mixta: 7.5 h. No se descuentan comidas previstas: solo pausas registradas como no computables. Los minutos extra no se eliminan por tolerancia.</p>
    {overtimeOnly ? <><div className="flex flex-wrap justify-between gap-3"><div className="flex flex-wrap gap-2">{([['pending','Pendientes'],['approved','Aprobadas'],['rejected','Rechazadas'],['all','Todas']] as const).map(([id,label]) => <button key={id} aria-pressed={statusFilter===id} onClick={() => setStatusFilter(id)} className={`rounded-full px-4 py-2 text-sm font-semibold ${statusFilter===id?'bg-white shadow-sm':'bg-gray-100 text-gray-500'}`}>{label}</button>)}</div><p className="text-sm text-gray-500">Total en vista: {formatHours(extra.reduce((s,j)=>s+j.overtime,0))}</p></div><div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr>{['Fecha','Empleado','Trabajadas','Extra calculada','Doble / triple','Revisión','Acción'].map((h)=><th key={h} className="px-4 py-4">{h}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{extra.map((day)=><tr key={day.key}><td className="px-4 py-4">{formatDate(day.date)}</td><td className="px-4 py-4 font-semibold">{names.get(day.employeeId)}</td><td className="px-4 py-4">{day.worked.toFixed(2)} h</td><td className="px-4 py-4">{day.overtime.toFixed(2)} h</td><td className="px-4 py-4">{day.double.toFixed(2)} / {day.triple.toFixed(2)} h</td><td className="px-4 py-4">{day.approval ? `${day.approval.status==='approved'?'Aprobadas':'Rechazadas'}: ${Number(day.approval.approved_hours).toFixed(2)} h` : <input aria-label={`Horas a aprobar de ${names.get(day.employeeId)} ${day.date}`} type="number" min="0.01" step="0.01" max={day.overtime.toFixed(2)} value={drafts[day.key] ?? day.overtime.toFixed(2)} onChange={(e)=>setDrafts({...drafts,[day.key]:e.target.value})} className="w-24 rounded-xl border border-gray-200 px-3 py-2" />}</td><td className="px-4 py-4"><div className="flex gap-3">{day.approval ? <button disabled={busy===day.key} onClick={()=>void review(day,'reopen')} className="text-teal-700">Reabrir</button> : <><button disabled={busy===day.key || !day.complete} onClick={()=>void review(day,'approve')} className="font-semibold text-teal-700">Aprobar</button><button disabled={busy===day.key} onClick={()=>void review(day,'reject')} className="font-semibold text-red-700">Rechazar</button></>}</div></td></tr>)}</tbody></table>{!extra.length&&<p className="p-10 text-center text-gray-500">No hay horas extras en esta vista.</p>}</div></> : <>
    <div className="grid gap-4 sm:grid-cols-3">{[['Horas efectivas',formatHours(visible.reduce((s,j)=>s+(j.worked??0),0))],['Horas ordinarias',formatHours(visible.reduce((s,j)=>s+j.ordinary,0))],['Horas extras',formatHours(visible.reduce((s,j)=>s+j.overtime,0))]].map(([label,value])=><article key={label} className="rounded-2xl border border-gray-100 bg-white p-5"><h2 className="text-sm text-gray-500">{label}</h2><p className="mt-2 text-2xl font-bold">{value}</p></article>)}</div>
    <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white"><table className="w-full min-w-[1000px] text-left text-sm"><thead className="bg-gray-50 text-xs text-gray-500"><tr>{['Fecha','Empleado','Entrada','Salida','Pausas descontadas','Efectivas','Ordinarias','Extra doble','Extra triple','Jornada / observaciones'].map((h)=><th key={h} className="px-4 py-4">{h}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{visible.map((j)=><tr key={j.id}><td className="px-4 py-4">{formatDate(j.date)}</td><td className="px-4 py-4 font-semibold">{names.get(j.employeeId)}</td><td className="px-4 py-4">{time(j.checkIn)}</td><td className="px-4 py-4">{time(j.checkOut)}</td><td className="px-4 py-4">{formatHours(j.breakHours)}</td><td className="px-4 py-4">{j.worked===null?'Pendiente':formatHours(j.worked)}</td><td className="px-4 py-4">{formatHours(j.ordinary)}</td><td className="px-4 py-4">{formatHours(j.double)}</td><td className="px-4 py-4">{formatHours(j.triple)}</td><td className="px-4 py-4"><span className="capitalize">{j.kind}</span>{j.warnings.map((w)=><p key={w} className="mt-1 text-xs text-amber-700">{w}</p>)}</td></tr>)}</tbody></table>{!visible.length&&<p className="p-10 text-center text-gray-500">No hay registros reales en este periodo.</p>}</div>
    {employeeId!=='all'&&<JourneyReviewPanel key={`${employeeId}:${endDate}`} employeeId={employeeId} date={endDate} admin />}
    <p className="text-xs text-gray-500">Los reportes contienen únicamente datos reales. No se calcula ISR, IMSS, subsidio ni nómina fiscal. La aprobación administrativa no elimina tiempo trabajado.</p>
    </>}
    </>}
  </div>;
}

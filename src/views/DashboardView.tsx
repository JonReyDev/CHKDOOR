import { currentPresence } from '@/lib/dashboard-presence';
import SpotlightCard from "@/components/react-bits/SpotlightCard";
import AnimatedMetric from "@/components/AnimatedMetric";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, type Employee, type ClockEntry, type AttendanceIncident } from "@/lib/supabase";
import { allRows } from "@/lib/query";
import { calculateJourneys, dateAt, offsetDate, weekStart, scheduleFor, type Schedule, type Assignment, type Journey } from "@/lib/jornada";
import { zonedDateTime } from "@/lib/utils";
import { formatHours } from "@/lib/utils";
import { Check, AlarmClock, UserX, Clock3, GripVertical, ChevronLeft, ChevronRight } from "lucide-react";
import { useReveal } from "@/hooks/useReveal";

type Summary = { present: number; absent: number; late: number; overtime: number; scheduled: boolean; pending: boolean };

const defaultOrder = ["Presentes", "Ausentes", "Retardos", "Horas extras"];

export default function DashboardView({ organizationId, timeZone, onViewRecords, onViewOvertime, userId }: { organizationId: string; timeZone: string; onViewRecords: () => void; onViewOvertime: () => void; userId: string }) {
  const storageKey = `chkdoor-dashboard-cards:${userId}:${organizationId}`;
  const [cardOrder, setCardOrder] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      if (Array.isArray(saved) && saved.length === defaultOrder.length && new Set(saved).size === defaultOrder.length && saved.every((value) => defaultOrder.includes(value))) return saved;
    } catch { /* Use the default order when storage is unavailable. */ }
    return defaultOrder;
  });
  const [draggedCard, setDraggedCard] = useState<string | null>(null);
  function moveCard(label: string, target: number) {
    setCardOrder((current) => {
      const next = current.filter((item) => item !== label);
      next.splice(target, 0, label);
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Keep the order for this session. */ }
      return next;
    });
  }

  const [selectedCard, setSelectedCard] = useState<string | null>(null);
  const [absentEmployees, setAbsentEmployees] = useState<Employee[]>([]);
  const detailRef = useRef<HTMLElement>(null);
  useEffect(() => { if (selectedCard) detailRef.current?.focus(); }, [selectedCard]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const revealRoot = useReveal(".dashboard-card", summary !== null);
  const [presentJourneys, setPresentJourneys] = useState<Journey[]>([]);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [activeEmployeeIds, setActiveEmployeeIds] = useState<Set<string>>(new Set());
  const [employeeNames, setEmployeeNames] = useState<Record<string,string>>({});
  const [error, setError] = useState("");
  const loadDashboard = useCallback(async () => {
    try {
      const day = dateAt(new Date(), timeZone);
      const start = zonedDateTime(offsetDate(weekStart(day), -1), "00:00", timeZone).toISOString();
      const end = zonedDateTime(offsetDate(day, 2), "00:00", timeZone).toISOString();
      const [employees, entries, versions, assignments, approvedLeave] = await Promise.all([
        allRows<Employee>((a,b) => supabase.from("employees").select("*").eq("organization_id",organizationId).order("id").range(a,b)),
        allRows<ClockEntry>((a,b) => supabase.from("effective_clock_entries").select("*").eq("organization_id",organizationId).eq("is_demo",false).gte("timestamp",start).lt("timestamp",end).order("timestamp").order("id").range(a,b)),
        allRows<{snapshot:Schedule; effective_from:string; captured_at:string}>((a,b) => supabase.from("schedule_versions").select("snapshot,effective_from,captured_at").eq("organization_id",organizationId).lte("effective_from",day).order("id").range(a,b)),
        allRows<Assignment>((a,b) => supabase.from("employee_schedule_assignments").select("*").eq("organization_id",organizationId).order("id").range(a,b)),
        allRows<AttendanceIncident>((a,b) => supabase.from("attendance_incidents").select("*").eq("organization_id",organizationId).eq("incident_date",day).in("source",["manual","whatsapp"]).eq("status","excused").in("incident_type",["vacation","permission","sick_leave"]).order("id").range(a,b)),
      ]);
      const schedules=versions.map((v)=>({...v.snapshot,effective_from:v.effective_from,captured_at:v.captured_at}));
      const allJourneys=calculateJourneys(entries,schedules,assignments,timeZone);
      const today=allJourneys.filter((j)=>j.date===day);
      const currentlyPresent=currentPresence(allJourneys);
      const active=employees.filter((e)=>e.active);
      // A prior check-in only means the employee arrived; it does not mean they
      // are still present after they have checked out. Derive current presence
      // from the day's effective journey state instead.
      const present=new Set(currentlyPresent.map((journey)=>journey.employeeId));
      const arrived=new Set(today.filter((journey)=>journey.checkIn).map((journey)=>journey.employeeId));
      const onLeave=new Set(approvedLeave.map((incident)=>incident.employee_id));
      const absentList: Employee[]=[];let pending=false;let scheduled=false;
      for(const employee of active){
        const schedule=scheduleFor(employee.id,day,schedules,assignments);
        if(!schedule)continue;scheduled=true;
        const ready=Date.now()>zonedDateTime(day,schedule.starts_at,timeZone).getTime()+schedule.grace_minutes*60000;
        if(onLeave.has(employee.id)||arrived.has(employee.id))continue;
        if(!ready)pending=true;else absentList.push(employee);
      }
      setPresentJourneys(currentlyPresent);setActiveEmployeeIds(new Set(active.map((employee) => employee.id)));setAbsentEmployees(absentList);setJourneys(today);setEmployeeNames(Object.fromEntries(employees.map((e)=>[e.id,e.name])));
      setSummary({present:active.filter((e)=>present.has(e.id)).length,absent:absentList.length,late:new Set(today.filter((j)=>j.late).map((j)=>j.employeeId)).size,overtime:today.reduce((sum,j)=>sum+j.overtime,0),scheduled,pending});setError('');
    } catch(e){setError(e instanceof Error?e.message:'No se pudo cargar el resumen.');}

  }, [organizationId, timeZone]);

  useEffect(() => {
    void loadDashboard();
    const timer = window.setInterval(() => { void loadDashboard(); }, 60_000);
    const channel = supabase.channel(`dashboard-${organizationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "clock_entries", filter: `organization_id=eq.${organizationId}` }, () => { void loadDashboard(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_incidents", filter: `organization_id=eq.${organizationId}` }, () => { void loadDashboard(); })
      .subscribe();
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, [organizationId, loadDashboard]);

  const cards = summary ? [
    { label: "Presentes", value: summary.present, detail: "Con jornada abierta, incluida la iniciada ayer", icon: Check, color: "bg-emerald-50 text-emerald-700" },
    { label: "Ausentes", value: !summary.scheduled || summary.pending ? "—" : summary.absent, detail: !summary.scheduled ? "Sin jornada programada" : summary.pending ? "Se calcula al terminar la tolerancia de los turnos" : "Sin entrada registrada", icon: UserX, color: "bg-rose-50 text-rose-700" },
    { label: "Retardos", value: summary.scheduled ? summary.late : "—", detail: "Entradas después de la tolerancia", icon: AlarmClock, color: "bg-amber-50 text-amber-700" },
    { label: "Horas extras", value: formatHours(summary.overtime), detail: "Jornadas cerradas · por revisar en Reportes", icon: Clock3, color: "bg-blue-50 text-blue-700" },
  ] : [];

  const rows = journeys.map((j)=>({id:j.id,name:employeeNames[j.employeeId]??'Empleado',checkIn:j.checkIn,checkOut:j.checkOut,hours:j.worked,present:Boolean(j.checkIn&&!j.checkOut)}));
  const timeLabel = (timestamp: string | null) => timestamp ? new Intl.DateTimeFormat("es-MX", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(timestamp)) : "—";

  return <div ref={revealRoot} className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold text-gray-900">Resumen de hoy</h1><span className="rounded-xl bg-white px-4 py-2 text-sm font-medium text-gray-500">{new Intl.DateTimeFormat("es-MX", { timeZone, dateStyle: "medium" }).format(new Date())}</span></header>
    {error ? <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}<button type="button" onClick={() => void loadDashboard()} className="ml-3 underline">Reintentar</button></div> : !summary ? <p role="status" className="py-12 text-center text-gray-500">Cargando resumen…</p> : <>
      <p className="text-xs text-gray-500">Selecciona una tarjeta para ver el detalle. Arrástrala o usa las flechas para cambiar su orden.</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{[...cards].sort((a, b) => cardOrder.indexOf(a.label) - cardOrder.indexOf(b.label)).map(({ label, value, detail, icon: Icon, color }, index) => <SpotlightCard theme="light" spotlightColor="#275F98" intensity={0.25} proximity={0} key={label} data-card={label} draggable onDragStart={(event) => { setDraggedCard(label); event.dataTransfer.setData("text/plain", label); event.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDraggedCard(null)} onDragOver={(event) => { if (draggedCard) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); if (draggedCard) moveCard(draggedCard, index); setDraggedCard(null); }} className={`dashboard-card relative flex items-center gap-4 rounded-2xl border border-gray-100 bg-white px-5 pb-5 pt-10 shadow-sm ${draggedCard === label ? "opacity-50" : ""}`}>
        <div className="absolute inset-x-3 top-2 flex items-center justify-between text-gray-400"><GripVertical aria-hidden="true" className="h-4 w-4 cursor-grab" /><div className="flex gap-1"><button type="button" disabled={index === 0} onClick={() => moveCard(label, index - 1)} aria-label={`Mover ${label} antes`} className="rounded p-1 hover:bg-gray-100 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button><button type="button" disabled={index === cards.length - 1} onClick={() => moveCard(label, index + 1)} aria-label={`Mover ${label} después`} className="rounded p-1 hover:bg-gray-100 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button></div></div><button type="button" onClick={() => setSelectedCard(label)} aria-label={`Ver detalle de ${label}`} aria-pressed={selectedCard === label} className="flex w-full items-center gap-4 rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"><span className={`grid h-14 w-14 shrink-0 place-items-center rounded-full ${color}`}><Icon className="h-7 w-7" /></span><div><h2 className="text-sm font-medium text-gray-500">{label}</h2><p className="mt-1 text-3xl font-bold text-gray-900"><AnimatedMetric value={value}/></p></div><span className="sr-only">{detail}</span><span aria-hidden="true" className="ml-auto text-blue-700">→</span></button></SpotlightCard>)}</div>
      {selectedCard && <section ref={detailRef} tabIndex={-1} aria-label={`Detalle de ${selectedCard}`} className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm focus:outline-none">
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold text-gray-900">{selectedCard} de hoy</h2><button type="button" onClick={() => setSelectedCard(null)} className="text-sm font-semibold text-blue-700">Cerrar detalle</button></div>
        {selectedCard === "Horas extras" && <button type="button" onClick={onViewOvertime} className="mt-3 text-sm font-semibold text-blue-700 hover:underline">Revisar en Horas extras →</button>}
        <p className="mt-2 text-sm text-gray-500">{cards.find((card) => card.label === selectedCard)?.detail}</p>
        {selectedCard === "Ausentes" ? <>
          {summary.pending && <p role="status" className="mt-3 text-sm text-amber-700">Hay turnos dentro de la tolerancia. Solo se muestran las ausencias cuya tolerancia ya terminó.</p>}
          {absentEmployees.length ? <ul className="mt-4 divide-y divide-gray-100">{absentEmployees.map((employee) => <li key={employee.id} className="py-3 font-semibold text-gray-900">{employee.name}<span className="ml-3 text-sm font-normal text-rose-700">Sin entrada registrada</span></li>)}</ul> : <p className="mt-4 text-sm text-gray-500">{summary.scheduled ? "No hay empleados ausentes confirmados hoy." : "No hay jornadas programadas hoy."}</p>}
        </> : (() => {
          const matching = (selectedCard === "Presentes" ? presentJourneys : journeys).filter((journey) => selectedCard === "Presentes" ? Boolean(journey.checkIn && !journey.checkOut && activeEmployeeIds.has(journey.employeeId)) : selectedCard === "Retardos" ? journey.late : journey.overtime > 0);
          const ids = [...new Set(matching.map((journey) => journey.employeeId))];
          return ids.length ? <ul className="mt-4 divide-y divide-gray-100">{ids.map((id) => <li key={id} className="py-3 font-semibold text-gray-900">{employeeNames[id] ?? "Empleado"}<span className="ml-3 text-sm font-normal text-gray-600">{selectedCard === "Horas extras" ? formatHours(matching.filter((journey) => journey.employeeId === id).reduce((sum, journey) => sum + journey.overtime, 0)) : selectedCard === "Retardos" ? "Entrada después de la tolerancia" : "Con entrada y sin salida"}</span></li>)}</ul> : <p className="mt-4 text-sm text-gray-500">No hay {selectedCard.toLowerCase()} para mostrar hoy.</p>;
        })()}
      </section>}
      <section className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm"><div className="flex items-center justify-between gap-3 p-6"><h2 className="text-lg font-bold text-gray-900">Registros de hoy</h2><button type="button" onClick={onViewRecords} className="text-sm font-semibold text-blue-700 hover:underline">Ver todos</button></div>{rows.length === 0 ? <p className="p-10 text-center text-sm text-gray-500">Todavía no hay entradas ni salidas registradas hoy.</p> : <div className="overflow-x-auto px-6 pb-6"><table className="w-full min-w-[540px] text-left text-sm"><thead className="bg-gray-50 text-xs text-gray-500"><tr>{["Nombre", "Entrada", "Salida", "Horas"].map((label) => <th key={label} scope="col" className="px-4 py-4 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{rows.reverse().map((row) => <tr key={row.id} className="hover:bg-gray-50"><td className="px-4 py-5 font-semibold text-gray-900"><span className={`mr-3 inline-block h-3 w-3 rounded-full ${row.present ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden="true" />{row.name}</td><td className="px-4 py-5 text-gray-600">{timeLabel(row.checkIn)}</td><td className="px-4 py-5 text-gray-600">{timeLabel(row.checkOut)}</td><td className="px-4 py-5 font-semibold text-gray-700">{row.hours === null ? "—" : formatHours(row.hours)}</td></tr>)}</tbody></table></div>}<p className="px-6 pb-5 text-xs text-gray-500">Horas entre entrada y salida. Las horas extras se calculan con el turno y la comida; se revisan en Reportes.</p></section>
    </>}
  </div>;
}

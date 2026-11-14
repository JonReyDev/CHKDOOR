import { currentPresence } from '@/lib/dashboard-presence';
import SpotlightCard from "@/components/react-bits/SpotlightCard";
import AnimatedMetric from "@/components/AnimatedMetric";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { supabase, type Employee, type ClockEntry, type AttendanceIncident } from "@/lib/supabase";
import { allRows } from "@/lib/query";
import { calculateJourneys, dateAt, offsetDate, weekStart, scheduleFor, type Schedule, type Assignment, type Journey } from "@/lib/jornada";
import { zonedDateTime } from "@/lib/utils";
import { formatHours } from "@/lib/utils";
import { Check, AlarmClock, UserX, Clock3, GripVertical, ChevronLeft, ChevronRight } from "lucide-react";
import { useReveal } from "@/hooks/useReveal";

type Summary = { present: number; absent: number; late: number; overtime: number; scheduled: boolean; pending: boolean };
type WeekDay = { date: string; label: string; arrived: number; scheduled: number; future: boolean };
type ShiftGroup = { name: string; startsAt: string; endsAt: string; people: number };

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
  const [weekDays, setWeekDays] = useState<WeekDay[]>([]);
  const [todayShifts, setTodayShifts] = useState<ShiftGroup[]>([]);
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
      const monday = weekStart(day);
      const week = Array.from({ length: 7 }, (_, index) => offsetDate(monday, index));
      setWeekDays(week.map((date) => {
        const dateJourneys = allJourneys.filter((journey) => journey.date === date);
        const checkedIn = new Set(dateJourneys.filter((journey) => journey.checkIn).map((journey) => journey.employeeId));
        const scheduledEmployees = active.filter((employee) => Boolean(scheduleFor(employee.id, date, schedules, assignments)));
        const label = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)).replace(".", "");
        return { date, label: label.charAt(0).toUpperCase() + label.slice(1), arrived: date <= day ? checkedIn.size : 0, scheduled: scheduledEmployees.length, future: date > day };
      }));
      const shiftGroups = new Map<string, ShiftGroup>();
      for (const employee of active) {
        const schedule = scheduleFor(employee.id, day, schedules, assignments);
        if (!schedule) continue;
        const group = shiftGroups.get(schedule.name) ?? { name: schedule.name, startsAt: schedule.starts_at.slice(0, 5), endsAt: schedule.ends_at.slice(0, 5), people: 0 };
        group.people += 1;
        shiftGroups.set(schedule.name, group);
      }
      setTodayShifts([...shiftGroups.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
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

  const maxArrivals = Math.max(1, ...weekDays.map((day) => day.arrived));
  const visibleCards = [...cards].sort((a, b) => cardOrder.indexOf(a.label) - cardOrder.indexOf(b.label));

  return <div ref={revealRoot} className="chkdor-dashboard space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4 px-1">
      <div><p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-[#275F98]">Panel de asistencia</p><h1 className="text-[clamp(2rem,3vw,3.25rem)] font-semibold leading-none tracking-tight text-[#142852]">Dashboard</h1><p className="mt-3 text-sm text-[#576b8d]">Todo lo que pasa con la asistencia de tu equipo, en un solo lugar.</p></div>
      <div className="flex flex-wrap gap-2"><button type="button" onClick={onViewRecords} className="rounded-full bg-[#18359A] px-5 py-3 text-sm font-semibold text-white shadow-md shadow-[#18359A]/15 transition hover:bg-[#142d86]">Ver registros</button><button type="button" onClick={onViewOvertime} className="rounded-full border border-[#18359A]/35 bg-white px-5 py-3 text-sm font-semibold text-[#18359A] transition hover:bg-[#eef2ff]">Revisar horas extra</button></div>
    </header>
    {error ? <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}<button type="button" onClick={() => void loadDashboard()} className="ml-3 font-semibold underline">Reintentar</button></div> : !summary ? <div role="status" className="rounded-3xl border border-white bg-white/80 py-16 text-center text-[#576b8d] shadow-sm">Cargando asistencia del equipo…</div> : <>
      <section aria-label="Indicadores de hoy" className="grid items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {visibleCards.map(({ label, value, detail, icon: Icon, color }, index) => {
          const primary = index === 0;
          const cardSurface = primary ? "#18359A" : label === "Presentes" ? "#eef5cc" : label === "Ausentes" ? "#fae2df" : label === "Retardos" ? "#ffe6d6" : "#dfe7fd";
          return <SpotlightCard theme="light" style={{ "--spotlight-card-surface": cardSurface } as CSSProperties} spotlightColor={primary ? "#A8C61F" : "#275F98"} intensity={0.2} proximity={0} key={label} data-card={label} draggable onDragStart={(event) => { setDraggedCard(label); event.dataTransfer.setData("text/plain", label); event.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDraggedCard(null)} onDragOver={(event) => { if (draggedCard) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); if (draggedCard) moveCard(draggedCard, index); setDraggedCard(null); }} className={`dashboard-card dashboard-stat-card relative min-h-[190px] rounded-[24px] border px-5 pb-5 pt-4 transition hover:-translate-y-0.5 ${primary ? "border-[#18359A] bg-[#18359A] text-white shadow-lg shadow-[#18359A]/15" : "border-white/70 bg-white text-[#142852] shadow-sm"} ${draggedCard === label ? "opacity-50" : ""}`}>
            <div className={`mb-5 flex items-center justify-between ${primary ? "text-white/85" : "text-[#576b8d]"}`}><span className="text-sm font-medium">{label}</span><div className="flex items-center gap-1"><GripVertical aria-hidden="true" className="h-4 w-4 cursor-grab" /><button type="button" disabled={index === 0} onClick={() => moveCard(label, index - 1)} aria-label={`Mover ${label} antes`} className="rounded-full p-1 hover:bg-black/5 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button><button type="button" disabled={index === cards.length - 1} onClick={() => moveCard(label, index + 1)} aria-label={`Mover ${label} después`} className="rounded-full p-1 hover:bg-black/5 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button></div></div>
            <button type="button" onClick={() => setSelectedCard(label)} aria-label={`Ver detalle de ${label}`} aria-pressed={selectedCard === label} className="flex w-full items-end justify-between gap-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#CC531B]"><div><p className={`text-[2.7rem] font-semibold leading-none tracking-tight ${primary ? "text-white" : "text-[#142852]"}`}><AnimatedMetric value={value}/></p><p className={`mt-4 line-clamp-2 text-xs leading-5 ${primary ? "text-white/75" : "text-[#576b8d]"}`}>{detail}</p></div><span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${primary ? "bg-white text-[#18359A]" : color}`}><Icon className="h-5 w-5" /></span></button>
          </SpotlightCard>;
        })}
      </section>
      {selectedCard && <section ref={detailRef} tabIndex={-1} aria-label={`Detalle de ${selectedCard}`} className="rounded-[24px] border border-[#d9e1f0] bg-white p-5 shadow-sm focus:outline-none">
        <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-[#275F98]">Detalle de hoy</p><h2 className="mt-1 text-lg font-semibold text-[#142852]">{selectedCard}</h2></div><button type="button" onClick={() => setSelectedCard(null)} className="rounded-full px-3 py-2 text-sm font-semibold text-[#18359A] hover:bg-[#eef2ff]">Cerrar</button></div>
        {selectedCard === "Horas extras" && <button type="button" onClick={onViewOvertime} className="mt-3 text-sm font-semibold text-[#18359A] hover:underline">Revisar en Horas extras →</button>}
        <p className="mt-2 text-sm text-[#576b8d]">{cards.find((card) => card.label === selectedCard)?.detail}</p>
        {selectedCard === "Ausentes" ? <>{summary.pending && <p role="status" className="mt-3 text-sm text-[#a84014]">Hay turnos dentro de la tolerancia; la ausencia se confirma al terminarla.</p>}{absentEmployees.length ? <ul className="mt-4 divide-y divide-gray-100">{absentEmployees.map((employee) => <li key={employee.id} className="py-3 font-semibold text-[#142852]">{employee.name}<span className="ml-3 text-sm font-normal text-[#a84014]">Sin entrada registrada</span></li>)}</ul> : <p className="mt-4 text-sm text-[#576b8d]">{summary.scheduled ? "No hay empleados ausentes confirmados hoy." : "No hay jornadas programadas hoy."}</p>}</> : (() => { const matching = (selectedCard === "Presentes" ? presentJourneys : journeys).filter((journey) => selectedCard === "Presentes" ? Boolean(journey.checkIn && !journey.checkOut && activeEmployeeIds.has(journey.employeeId)) : selectedCard === "Retardos" ? journey.late : journey.overtime > 0); const ids = [...new Set(matching.map((journey) => journey.employeeId))]; return ids.length ? <ul className="mt-4 divide-y divide-gray-100">{ids.map((id) => <li key={id} className="py-3 font-semibold text-[#142852]">{employeeNames[id] ?? "Empleado"}<span className="ml-3 text-sm font-normal text-[#576b8d]">{selectedCard === "Horas extras" ? formatHours(matching.filter((journey) => journey.employeeId === id).reduce((sum, journey) => sum + journey.overtime, 0)) : selectedCard === "Retardos" ? "Entrada después de la tolerancia" : "Con entrada y sin salida"}</span></li>)}</ul> : <p className="mt-4 text-sm text-[#576b8d]">No hay {selectedCard.toLowerCase()} para mostrar hoy.</p>; })()}
      </section>}

      <div className="grid gap-4 xl:grid-cols-12">
        <section className="dashboard-panel xl:col-span-8" aria-labelledby="weekly-attendance-title">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><h2 id="weekly-attendance-title" className="text-lg font-semibold text-[#142852]">Asistencia de la semana</h2><p className="mt-1 text-sm text-[#576b8d]">Colaboradores que registraron entrada por día.</p></div><span className="rounded-full bg-[#eef2ff] px-3 py-1.5 text-xs font-semibold text-[#18359A]">{new Intl.DateTimeFormat("es-MX", { timeZone, dateStyle: "medium" }).format(new Date())}</span></div>
        <div className="grid h-[190px] grid-cols-7 items-end gap-2 sm:gap-4">{weekDays.map((day) => { const height = day.future ? 12 : day.arrived ? Math.max(22, Math.round(day.arrived / maxArrivals * 100)) : 0; return <div key={day.date} className="flex h-full flex-col items-center justify-end gap-2"><span className="text-xs font-semibold text-[#576b8d]">{day.future ? "·" : day.arrived}</span><div className={`flex w-full max-w-16 items-end overflow-hidden rounded-full ${day.future ? "bg-[#f5f7fc]" : "bg-[#e9edf6]"}`} style={{ height: "132px" }} title={`${day.label}: ${day.future ? "pendiente" : `${day.arrived} de ${day.scheduled} programados`}`}><div className={`w-full rounded-full transition-all ${day.future ? "bg-[repeating-linear-gradient(135deg,#d9e1f0_0_4px,#f5f7fc_4px_9px)]" : day.arrived === 0 ? "bg-transparent" : day.date === dateAt(new Date(), timeZone) ? "bg-[#18359A]" : "bg-[#3655BE]"}`} style={{ height: `${height}%` }} /></div><span className={`text-xs font-medium ${day.date === dateAt(new Date(), timeZone) ? "text-[#18359A]" : "text-[#40577c]"}`}>{day.label}</span></div>; })}</div>
          <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-4 text-xs text-[#576b8d]"><span>Registros reales · se actualiza cada minuto</span><span>{activeEmployeeIds.size} {activeEmployeeIds.size === 1 ? "colaborador activo" : "colaboradores activos"}</span></div>
        </section>
        <section className="dashboard-panel xl:col-span-4" aria-labelledby="today-focus-title">
          <div className="mb-5"><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#275F98]">Prioridad</p><h2 id="today-focus-title" className="mt-1 text-lg font-semibold text-[#142852]">Atención de hoy</h2></div>
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-2xl bg-[#f5f7fc] px-4 py-3"><span className="text-sm text-[#576b8d]">Equipo activo</span><strong className="text-lg text-[#142852]">{activeEmployeeIds.size}</strong></div>
            <div className="flex items-center justify-between rounded-2xl bg-[#f6f9e8] px-4 py-3"><span className="text-sm text-[#51620d]">Presentes ahora</span><strong className="text-lg text-[#34410c]">{summary.present}</strong></div>
            <div className="flex items-center justify-between rounded-2xl bg-[#fff5ee] px-4 py-3"><span className="text-sm text-[#8e3411]">Ausencias confirmadas</span><strong className="text-lg text-[#732b11]">{!summary.scheduled || summary.pending ? "—" : summary.absent}</strong></div>
          </div>
          {absentEmployees.length > 0 && <ul className="mt-4 space-y-2">{absentEmployees.slice(0, 3).map((employee) => <li key={employee.id} className="flex items-center gap-2 text-sm text-[#576b8d]"><span className="h-2 w-2 rounded-full bg-[#CC531B]" />{employee.name}</li>)}</ul>}
          {summary.pending && <p className="mt-4 text-xs leading-5 text-[#8e3411]">La tolerancia de algunos turnos sigue corriendo; las ausencias se confirmarán al terminar.</p>}
          <button type="button" onClick={onViewRecords} className="mt-5 w-full rounded-full bg-[#18359A] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#142d86]">Abrir movimientos de hoy</button>
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        <section className="dashboard-panel overflow-hidden p-0 xl:col-span-8" aria-labelledby="today-records-title">
          <div className="flex items-center justify-between gap-3 p-5 sm:p-6"><div><h2 id="today-records-title" className="text-lg font-semibold text-[#142852]">Movimientos de hoy</h2><p className="mt-1 text-sm text-[#576b8d]">{rows.length} {rows.length === 1 ? "jornada" : "jornadas"} registradas</p></div><button type="button" onClick={onViewRecords} className="rounded-full border border-[#18359A]/25 px-4 py-2 text-sm font-semibold text-[#18359A] hover:bg-[#eef2ff]">Ver todos</button></div>
          {rows.length === 0 ? <p className="px-6 pb-8 text-sm text-[#576b8d]">Todavía no hay entradas ni salidas registradas hoy.</p> : <div className="overflow-x-auto px-5 pb-5"><table className="w-full min-w-[520px] text-left text-sm"><thead className="bg-[#f5f7fc] text-xs text-[#576b8d]"><tr>{["Colaborador", "Entrada", "Salida", "Horas"].map((label) => <th key={label} scope="col" className="px-3 py-3 font-semibold">{label}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{[...rows].reverse().map((row) => <tr key={row.id} className="transition hover:bg-[#f9faff]"><td className="px-3 py-4 font-semibold text-[#142852]"><span className={`mr-3 inline-block h-2.5 w-2.5 rounded-full ${row.present ? "bg-[#A8C61F]" : "bg-[#CC531B]"}`} aria-hidden="true" />{row.name}</td><td className="px-3 py-4 text-[#576b8d]">{timeLabel(row.checkIn)}</td><td className="px-3 py-4 text-[#576b8d]">{timeLabel(row.checkOut)}</td><td className="px-3 py-4 font-semibold text-[#30466e]">{row.hours === null ? "—" : formatHours(row.hours)}</td></tr>)}</tbody></table></div>}
          <p className="px-6 pb-5 text-xs text-[#576b8d]">Horas entre entrada y salida. Las horas extras se revisan en Reportes.</p>
        </section>
        <section className="dashboard-panel xl:col-span-4" aria-labelledby="today-shifts-title">
          <div className="mb-4 flex items-center justify-between gap-3"><div><h2 id="today-shifts-title" className="text-lg font-semibold text-[#142852]">Turnos de hoy</h2><p className="mt-1 text-sm text-[#576b8d]">Personas programadas por horario.</p></div><Clock3 className="h-5 w-5 text-[#275F98]" /></div>
          {todayShifts.length ? <ul className="divide-y divide-gray-100">{todayShifts.map((shift) => <li key={shift.name} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-[#142852]">{shift.name}</p><p className="mt-1 text-xs text-[#576b8d]">{shift.startsAt} – {shift.endsAt}</p></div><span className="shrink-0 rounded-full bg-[#eef2ff] px-3 py-1 text-xs font-semibold text-[#18359A]">{shift.people} {shift.people === 1 ? "persona" : "personas"}</span></li>)}</ul> : <p className="rounded-2xl bg-[#f5f7fc] p-4 text-sm text-[#576b8d]">No hay turnos programados para hoy.</p>}
        </section>
      </div>
    </>}
  </div>;
}

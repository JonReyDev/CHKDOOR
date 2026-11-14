import { zonedDateTime } from './utils.ts';

export type Punch = { id: string; employee_id: string; type: 'in' | 'out' | 'break_start' | 'break_end'; timestamp: string; is_demo?: boolean; raw_message?: string | null; break_paid?: boolean; source?: string; correction_of_entry_id?: string | null };
export type Schedule = { id?: string; name: string; weekday: number; starts_at: string; ends_at: string; grace_minutes: number; lunch_minutes: number; lunch_paid?: boolean; active: boolean; effective_from?: string; captured_at?: string };
export type Assignment = { employee_id: string; schedule_name: string; starts_on: string; ends_on: string | null };
export type Journey = { id: string; employeeId: string; date: string; checkIn: string; checkOut: string; worked: number | null; breakHours: number; ordinary: number; overtime: number; double: number; triple: number; segments: { date: string; hours: number }[]; allocations: { date: string; worked: number; ordinary: number; overtime: number; double: number; triple: number }[]; nightWorked: number; kind: 'diurna' | 'nocturna' | 'mixta'; dailyLimit: number; weeklyLimit: number; late: boolean; source: string; warnings: string[] };
export const dateAt = (instant: string | Date, zone: string) => new Date(instant).toLocaleDateString('sv-SE', { timeZone: zone });
export const offsetDate = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export function weekStart(date: string) { return offsetDate(date, -(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7); }
export function weeklyLimit(year: number) { return year <= 2026 ? 48 : year === 2027 ? 46 : year === 2028 ? 44 : year === 2029 ? 42 : 40; }
export function doubleLimit(year: number) { return year <= 2027 ? 9 : year === 2028 ? 10 : year === 2029 ? 11 : 12; }
const ms = (s: string) => Date.parse(s);
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
export function scheduleFor(employeeId: string, day: string, schedules: Schedule[], assignments: Assignment[], checkIn?: string, zone = 'America/Mexico_City') {
  const assignment = assignments.find((a) => a.employee_id === employeeId && a.starts_on <= day && (!a.ends_on || a.ends_on >= day));
  const versions = new Map<string, Schedule>();
  for (const row of schedules) {
    if (row.weekday !== weekday(day) || (row.effective_from && row.effective_from > day)) continue;
    const key = `${row.name}:${row.weekday}`;
    const old = versions.get(key);
    if (!old || `${row.effective_from ?? ''}:${row.captured_at ?? ''}` >= `${old.effective_from ?? ''}:${old.captured_at ?? ''}`) versions.set(key, row);
  }
  const candidates = [...versions.values()].filter((s) => s.active && (!assignment || s.name === assignment.schedule_name));
  // Ambiguous schedules require an explicit assignment; never guess from a late arrival.
  if (candidates.length !== 1) return undefined;
  void checkIn; void zone;
  return candidates[0];
}
function nightHours(start: number, end: number, zone: string) {
  let night = 0;
  // Walk local 06:00/20:00 boundaries, preserving timezone transitions.
  for (let day = offsetDate(dateAt(new Date(start), zone), -1); day <= dateAt(new Date(end), zone); day = offsetDate(day, 1)) {
    const a = zonedDateTime(day, '20:00', zone).getTime();
    const b = zonedDateTime(offsetDate(day, 1), '06:00', zone).getTime();
    night += Math.max(0, Math.min(end, b) - Math.max(start, a)) / 3_600_000;
  }
  return night;
}
export function calculateJourneys(punches: Punch[], schedules: Schedule[], assignments: Assignment[], zone: string): Journey[] {
  const rows: Journey[] = [];
  const employeeIds = [...new Set(punches.map((p) => p.employee_id))];
  for (const employeeId of employeeIds) {
    let opened: Punch | undefined;
    let pause: Punch | undefined;
    let unpaid = 0; let unpaidNight = 0; let unpaidIntervals: [number,number][] = []; let warnings: string[] = [];
    const openRow = (entry: Punch, warning: string) => rows.push({ id: entry.id, employeeId, date: dateAt(entry.timestamp, zone), checkIn: entry.type === 'in' ? entry.timestamp : '', checkOut: entry.type === 'out' ? entry.timestamp : '', worked: null, breakHours: 0, ordinary: 0, overtime: 0, double: 0, triple: 0, segments: [], allocations: [], nightWorked: 0, kind: 'diurna', dailyLimit: 8, weeklyLimit: weeklyLimit(Number(dateAt(entry.timestamp, zone).slice(0,4))), late: (() => { const s=scheduleFor(employeeId,dateAt(entry.timestamp,zone),schedules,assignments); return entry.type==='in' && !!s && ms(entry.timestamp)>zonedDateTime(dateAt(entry.timestamp,zone),s.starts_at,zone).getTime()+s.grace_minutes*60000; })(), source: entry.source ?? '', warnings: [warning] });
    for (const p of punches.filter((p) => p.employee_id === employeeId && !p.is_demo && !p.raw_message?.startsWith('[SIMULACIÓN]')).sort((a,b) => ms(a.timestamp) - ms(b.timestamp) || a.id.localeCompare(b.id))) {
      if (p.type === 'in') {
        if (opened) openRow(opened, 'Entrada sin salida; requiere corrección');
        opened = p; pause = undefined; unpaid = 0; unpaidNight = 0; unpaidIntervals = []; warnings = []; continue;
      }
      if (!opened) { openRow(p, 'Movimiento sin entrada previa'); continue; }
      if (p.type === 'break_start') { if (pause) warnings.push('Pausa duplicada'); else pause = p; continue; }
      if (p.type === 'break_end') {
        if (!pause || ms(p.timestamp) <= ms(pause.timestamp)) warnings.push('Fin de pausa sin inicio válido');
        else if (pause.break_paid === false) { unpaid += (ms(p.timestamp) - ms(pause.timestamp)) / 3_600_000; unpaidNight += nightHours(ms(pause.timestamp), ms(p.timestamp), zone); unpaidIntervals.push([ms(pause.timestamp),ms(p.timestamp)]); }
        pause = undefined; continue;
      }
      const start = ms(opened.timestamp), end = ms(p.timestamp);
      if (end <= start || end - start > 24 * 3_600_000 || pause || warnings.length) {
        openRow(opened, pause ? 'Pausa sin término; requiere corrección' : warnings[0] ?? 'Jornada de duración inválida'); opened = undefined; pause = undefined; continue;
      }
      const date = dateAt(opened.timestamp, zone);
      const schedule = scheduleFor(employeeId, date, schedules, assignments, opened.timestamp, zone);
      const worked = Math.max(0, (end - start) / 3_600_000 - unpaid);
      const night = Math.max(0, nightHours(start, end, zone) - unpaidNight);
      const kind = night >= 3.5 ? 'nocturna' : night > 0 ? 'mixta' : 'diurna';
      const dailyLimit = kind === 'nocturna' ? 7 : kind === 'mixta' ? 7.5 : 8;
      let planned = dailyLimit;
      if (schedule) {
        const endDay = schedule.ends_at <= schedule.starts_at ? offsetDate(date, 1) : date;
        planned = (zonedDateTime(endDay, schedule.ends_at, zone).getTime() - zonedDateTime(date, schedule.starts_at, zone).getTime()) / 3_600_000;
        if (schedule.lunch_paid === false) planned -= schedule.lunch_minutes / 60;
      } else warnings.push('Sin turno único asignado: se aplica límite legal diario');
      const segments: {date:string;hours:number}[]=[];
      for(let cursor=start;cursor<end;){
        const segmentDay=dateAt(new Date(cursor),zone);
        const finish=Math.min(end,zonedDateTime(offsetDate(segmentDay,1),'00:00',zone).getTime());
        const excluded=unpaidIntervals.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(finish,b)-Math.max(cursor,a)),0);
        segments.push({date:segmentDay,hours:Math.max(0,(finish-cursor-excluded)/3600000)});cursor=finish;
      }
      rows.push({ id: opened.id, employeeId, date, checkIn: opened.timestamp, checkOut: p.timestamp, worked, breakHours: unpaid, ordinary: Math.min(worked, Math.max(0, Math.min(planned, dailyLimit))), overtime: 0, double: 0, triple: 0, segments, allocations: [], nightWorked: night, kind, dailyLimit, weeklyLimit: weeklyLimit(Number(date.slice(0,4))), late: Boolean(schedule && start > zonedDateTime(date, schedule.starts_at, zone).getTime() + schedule.grace_minutes * 60_000), source: opened.source ?? '', warnings });
      opened = undefined;
    }
    if (opened) openRow(opened, 'Jornada abierta');
  }
  const dayNight = new Map<string,number>();
  const dayWorked = new Map<string,number>();
  for(const row of rows){const key=`${row.employeeId}:${row.date}`; dayNight.set(key,(dayNight.get(key)??0)+row.nightWorked); dayWorked.set(key,(dayWorked.get(key)??0)+(row.worked??0));}
  const dailyOrdinary = new Map<string, number>();
  const weeklyOrdinary = new Map<string, number>();
  const weeklyExtra = new Map<string, number>();
  const extraDays = new Map<string, Set<string>>();
  for (const row of rows.sort((a,b) => a.checkIn.localeCompare(b.checkIn) || a.id.localeCompare(b.id))) {
    if (row.worked === null) continue;
    const dayKey = `${row.employeeId}:${row.date}`;
    const night=dayNight.get(dayKey)??0;
    row.kind=night>=3.5?'nocturna':night>0?'mixta':'diurna';
    row.dailyLimit=row.kind==='nocturna'?7:row.kind==='mixta'?7.5:8;
    const candidate=Math.max(0,Math.min(row.ordinary,row.dailyLimit-(dailyOrdinary.get(dayKey)??0)));
    let remaining=candidate; row.ordinary=0;row.overtime=0;row.double=0;row.triple=0;
    for(const segment of row.segments){
      const year=Number(segment.date.slice(0,4));
      const weekKey=`${row.employeeId}:${weekStart(segment.date)}`;
      const used=weeklyOrdinary.get(weekKey)??0;
      const ordinary=Math.max(0,Math.min(segment.hours,remaining,weeklyLimit(year)-used));
      remaining-=ordinary;
      const extraHours=segment.hours-ordinary;
      const extra=weeklyExtra.get(weekKey)??0;
      const doubled=Math.max(0,Math.min(extraHours,doubleLimit(year)-extra));
      row.ordinary+=ordinary;row.overtime+=extraHours;row.double+=doubled;row.triple+=extraHours-doubled;
      row.allocations.push({date:segment.date,worked:segment.hours,ordinary,overtime:extraHours,double:doubled,triple:extraHours-doubled});
      weeklyOrdinary.set(weekKey,used+ordinary);weeklyExtra.set(weekKey,extra+extraHours);
      const dates=extraDays.get(weekKey)??new Set<string>();
      if(extraHours>0)dates.add(row.date);
      extraDays.set(weekKey,dates);
      if(extra+extraHours>doubleLimit(year)+4)row.warnings.push('Supera el máximo semanal extraordinario');
      if(dates.size>4)row.warnings.push('Horas extras en más de 4 días de la semana');
    }
    dailyOrdinary.set(dayKey,(dailyOrdinary.get(dayKey)??0)+row.ordinary);
    if((dayWorked.get(dayKey)??0)>12)row.warnings.push('Supera 12 horas diarias');
    if((dayWorked.get(dayKey)??0)-row.dailyLimit>4)row.warnings.push('Supera 4 horas extras diarias');

  }
  return rows;
}

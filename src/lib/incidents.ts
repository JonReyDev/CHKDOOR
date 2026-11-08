import { dateAt, offsetDate, scheduleFor, type Punch, type Schedule, type Assignment } from './jornada.ts';
import { zonedDateTime } from './utils.ts';

type Worker = { id: string; active: boolean; hired_on: string };
type Leave = { employee_id: string; incident_date: string; incident_type: string; source: string; status: string };
export type AutomaticIncident = { employee_id: string; incident_date: string; incident_type: 'late_arrival' | 'missing_check_in' | 'missing_check_out'; scheduled_at: string; related_entry_id: string | null };
export type IncidentSnapshot = { revision: string; now: string; time_zone: string; employees: Worker[]; entries: Punch[]; schedules: Schedule[]; assignments: Assignment[]; incidents: Leave[] };

/** Pure detector, shared by scheduled processing and regression tests. */
export function detectIncidents(snapshot: IncidentSnapshot) {
  const { employees, schedules, assignments, incidents, time_zone: zone } = snapshot;
  const now = new Date(snapshot.now);
  const today = dateAt(now, zone);
  const desired: AutomaticIncident[] = [];
  const covered: Array<{ employee_id: string; incident_date: string }> = [];
  for (const employee of employees.filter((e) => e.active)) {
    const entries = snapshot.entries.filter((e) => e.employee_id === employee.id && !e.is_demo && !e.raw_message?.startsWith('[SIMULACIÓN]') && Date.parse(e.timestamp) <= now.getTime())
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.id.localeCompare(b.id));
    for (let offset = 13; offset >= 0; offset--) {
      const day = offsetDate(today, -offset);
      if (day < employee.hired_on) continue;
      // Even a removed schedule must clear a previously generated incident.
      covered.push({ employee_id: employee.id, incident_date: day });
      const schedule = scheduleFor(employee.id, day, schedules, assignments);
      if (!schedule) continue;
      if (incidents.some((i) => i.employee_id === employee.id && i.incident_date === day && ['manual', 'whatsapp'].includes(i.source) && i.status === 'excused' && ['vacation', 'permission', 'sick_leave'].includes(i.incident_type))) continue;
      const start = zonedDateTime(day, schedule.starts_at, zone).getTime();
      const end = zonedDateTime(schedule.ends_at <= schedule.starts_at ? offsetDate(day, 1) : day, schedule.ends_at, zone).getTime();
      const startDeadline = start + schedule.grace_minutes * 60000;
      const endDeadline = end + schedule.grace_minutes * 60000;
      if (now.getTime() <= startDeadline) continue;
      const checkIn = entries.find((e) => e.type === 'in' && Date.parse(e.timestamp) >= start - 4 * 3600000 && Date.parse(e.timestamp) <= endDeadline);
      const add = (type: AutomaticIncident['incident_type'], timestamp: number, entry: string | null) => desired.push({ employee_id: employee.id, incident_date: day, incident_type: type, scheduled_at: new Date(timestamp).toISOString(), related_entry_id: entry });
      if (!checkIn) { add('missing_check_in', start, null); continue; }
      if (Date.parse(checkIn.timestamp) > startDeadline) add('late_arrival', start, checkIn.id);
      // A following day's departure must never close this day's missing exit.
      const nextBoundary = entries.slice(entries.indexOf(checkIn) + 1).find((e) => e.type === 'in' || e.type === 'out');
      const closed = nextBoundary?.type === 'out' && Date.parse(nextBoundary.timestamp) - Date.parse(checkIn.timestamp) <= 24 * 3600000;
      if (now.getTime() > endDeadline && !closed) add('missing_check_out', end, checkIn.id);
    }
  }
  return { desired, covered };
}

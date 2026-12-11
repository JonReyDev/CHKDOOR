import type { Journey } from './jornada';
// Presence follows the latest shift, including a shift started yesterday.
// An abandoned punch older than a full day belongs in irregular records.
export function currentPresence(journeys: Journey[], now = new Date()): Journey[] {
  const latest = new Map<string, Journey>();
  for (const journey of journeys) {
    const start = Date.parse(journey.checkIn);
    if (!Number.isFinite(start) || start > now.getTime()) continue;
    const previous = latest.get(journey.employeeId);
    if (!previous || start > Date.parse(previous.checkIn)) latest.set(journey.employeeId, journey);
  }
  return [...latest.values()].filter(journey => !journey.checkOut && now.getTime() - Date.parse(journey.checkIn) < 24 * 60 * 60 * 1000);
}

export function pendingLateCount(journeys: Pick<Journey, 'employeeId' | 'late'>[], acceptedEmployeeIds: ReadonlySet<string>): number {
  return new Set(journeys.filter(journey => journey.late && !acceptedEmployeeIds.has(journey.employeeId)).map(journey => journey.employeeId)).size;
}

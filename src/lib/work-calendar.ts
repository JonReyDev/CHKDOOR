import { offsetDate } from './jornada.ts';

function nthWeekday(year: number, month: number, weekday: number, occurrence: number) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return `${year}-${String(month).padStart(2, '0')}-${String(1 + (weekday - first + 7) % 7 + (occurrence - 1) * 7).padStart(2, '0')}`;
}

export function mexicanMandatoryHolidays(year: number) {
  const dates = [
    `${year}-01-01`, nthWeekday(year, 2, 1, 1), nthWeekday(year, 3, 1, 3),
    `${year}-05-01`, `${year}-09-16`, nthWeekday(year, 11, 1, 3), `${year}-12-25`,
  ];
  if ((year - 2024) % 6 === 0) dates.push(`${year}-10-01`);
  return dates;
}

export function calculateAnnualWorkCalendar(input: {
  year: number;
  weekdays: number[];
  weeklyHours: number;
  additionalClosures: number;
  vacationDays: number;
}) {
  const { year, weekdays, weeklyHours } = input;
  const weekdaySet = new Set(weekdays);
  const daysInYear = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86_400_000;
  let scheduledDays = 0;
  for (let index = 0; index < daysInYear; index += 1) {
    const day = offsetDate(`${year}-01-01`, index);
    if (weekdaySet.has(new Date(`${day}T12:00:00Z`).getUTCDay())) scheduledDays += 1;
  }
  const holidays = mexicanMandatoryHolidays(year).filter((day) => weekdaySet.has(new Date(`${day}T12:00:00Z`).getUTCDay())).length;
  const afterHolidays = Math.max(0, scheduledDays - holidays);
  const afterClosures = Math.max(0, afterHolidays - Math.max(0, Math.floor(input.additionalClosures)));
  const afterVacation = Math.max(0, afterClosures - Math.max(0, Math.floor(input.vacationDays)));
  const hoursPerDay = weekdays.length ? weeklyHours / weekdays.length : 0;
  return {
    year, scheduledDays, holidayDays: holidays, afterHolidays,
    afterClosures, workDaysAfterVacation: afterVacation,
    hoursPerDay, hoursBeforeVacation: afterClosures * hoursPerDay,
    hoursAfterVacation: afterVacation * hoursPerDay,
  };
}

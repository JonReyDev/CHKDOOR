/** Clockwise degrees from twelve, evaluated in the company's IANA time zone. */
export function clockAngles(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date);
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value ?? 0);
  const hours = value('hour') % 12;
  const minutes = value('minute');
  const seconds = value('second');
  return { hour: hours * 30 + minutes / 2 + seconds / 120, minute: minutes * 6 + seconds / 10 };
}

/** Cross twelve without animating backwards through an entire revolution. */
export function nearestClockAngle(current: number, target: number) {
  const normalized = ((current % 360) + 360) % 360;
  const delta = ((target - normalized + 540) % 360) - 180;
  return current + delta;
}

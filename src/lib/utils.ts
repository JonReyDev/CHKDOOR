export function normalizePhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (/^521\d{10}$/.test(digits)) return `52${digits.slice(3)}`;
  if (/^52\d{10}$/.test(digits)) return digits;
  if (/^\d{10}$/.test(digits)) return `52${digits}`;
  return digits;
}

export function isValidMexicanPhone(phone: string): boolean {
  const digits = normalizePhoneNumber(phone).replace(/\D/g, "");
  if (!/^52\d{10}$/.test(digits)) return false;
  const local = digits.slice(2);
  return /^[1-9]\d{9}$/.test(local) && !/^\d*(?:0{10}|1{10}|2{10}|3{10}|4{10}|5{10}|6{10}|7{10}|8{10}|9{10})$/.test(local);
}

export function normalizeCurp(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]/g, "");
}

const CURP_STATE_CODES = new Set([
  "AS", "BC", "BS", "CC", "CL", "CM", "CS", "CH", "DF", "DG", "GT", "GR",
  "HG", "JC", "MC", "MN", "MS", "NT", "NL", "OC", "PL", "QT", "QR", "SP",
  "SL", "SR", "TC", "TS", "TL", "VZ", "YN", "ZS", "NE",
]);

export function isValidCurp(value: string): boolean {
  const curp = normalizeCurp(value);
  if (!/^[A-ZÑ]{4}\d{6}[HMX][A-Z]{2}[B-DF-HJ-NP-TV-ZÑ]{3}[A-Z0-9]\d$/.test(curp)) return false;
  if (!CURP_STATE_CODES.has(curp.slice(11, 13))) return false;
  const month = Number(curp.slice(6, 8));
  const day = Number(curp.slice(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const alphabet = "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";
  let sum = 0;
  for (let index = 0; index < 17; index += 1) {
    sum += alphabet.indexOf(curp[index]) * (18 - index);
  }
  return (10 - (sum % 10)) % 10 === Number(curp[17]);
}

export function formatPhone(phone: string): string {
  const digits = normalizePhoneNumber(phone).replace(/\D/g, "");
  if (!digits) return phone;

  if (digits.startsWith("52") && digits.length === 12) {
    const local = digits.slice(2);
    return `+52 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  }

  if (digits.length >= 12) {
    const country = digits.slice(0, 2);
    const rest = digits.slice(2);
    if (rest.length >= 9) {
      return `+${country} ${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`;
    }
  }

  if (digits.length >= 10) {
    return `+${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }

  return phone;
}

export function formatDate(date: string | Date): string {
  const value = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T12:00:00Z` : date;
  return new Date(value).toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  timeZone: "America/Mexico_City",
  });
}

export function zonedDateTime(date: string, time: string, timeZone = "America/Mexico_City"): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.slice(0, 5).split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let instant = target;
  for (let pass = 0; pass < 3; pass += 1) {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(instant));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    instant += target - Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute));
  }
  return new Date(instant);
}

export function formatDateTime(date: string | Date): string {
  return new Date(date).toLocaleString("es-MX", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Mexico_City",
  });
}

export function formatTime(date: string | Date): string {
  return new Date(date).toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Mexico_City",
  });
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
  minimumFractionDigits: 2,
  }).format(amount);
}

export function formatHours(hours: number): string {
  const totalMinutes = Math.max(0, Math.round(hours * 60));
  return `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`;
}

export function todayInTimezone(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "America/Mexico_City" });
}

export function getDayName(date: string | Date): string {
  return new Date(date).toLocaleDateString("es-MX", {
    weekday: "long",
    timeZone: "America/Mexico_City",
  });
}

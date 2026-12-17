export type AttendanceDocumentHeader = {
  legalName: string;
  rfc: string;
  imssEmployerRegistration: string;
  workCenterName: string;
  workCenterAddress: string;
  startDate: string;
  endDate: string;
};

const detailHeadings = [
  "Fecha (AAAA-MM-DD)",
  "Nombre completo",
  "Identificador único",
  "CURP",
  "Puesto",
  "Área / cuadrilla",
  "Entrada",
  "Salida",
  "Inicio descanso",
  "Fin descanso",
  "Tipo de jornada",
  "Horas de jornada",
  "Horas efectivas",
  "Incidencia",
  "Observaciones del sistema",
  "Evidencia del registro",
  "Correcciones: anterior -> nuevo; quién; cuándo",
];

export function buildAttendanceDocumentRows(header: AttendanceDocumentHeader, details: string[][]) {
  return [
    ["REGISTRO DE ASISTENCIA POR CENTRO DE TRABAJO"],
    ["Razón social", header.legalName],
    ["RFC del patrón", header.rfc],
    ["Registro patronal ante el IMSS", header.imssEmployerRegistration],
    ["Centro de trabajo", header.workCenterName],
    ["Domicilio del centro", header.workCenterAddress],
    ["Periodo", `Del ${header.startDate} al ${header.endDate}`],
    ["Evidencia electrónica", "Se identifica el origen y el ID del mensaje o la persona que hizo la captura manual; no es una firma electrónica certificada."],
    [],
    detailHeadings,
    ...details,
  ];
}

export function isMexicanRfc(value: string) {
  return /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(value.trim().toUpperCase());
}

export function attendanceIncidentCode(types: string[], hasAttendance: boolean, late: boolean, scheduled: boolean) {
  const catalogCode = types.find((type) => /^(HE[1-5]|TRAB|PCS|PSS|ATRB|ATRY|ENFG|INC|MAT|VAC|FINJ|CAST|RET|L140|DFT)$/.test(type));
  if (catalogCode) return catalogCode;
  if (types.includes("vacation")) return "VACACIONES";
  if (types.includes("sick_leave")) return "INCAPACIDAD";
  if (types.includes("permission")) return "PERMISO";
  if (types.some((type) => ["missing_check_in", "missing_check_out", "early_departure"].includes(type))) return "FALTA";
  if (types.includes("late_arrival") || late) return "RETARDO";
  if (types.includes("other")) return "OTRA";
  if (hasAttendance || types.length) return "ASISTENCIA";
  return scheduled ? "FALTA" : "DESCANSO";
}

export function formatReportTime(value: string | null | undefined, timeZone: string) {
  if (!value) return "Sin registro";
  return new Intl.DateTimeFormat("es-MX", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));
}

export type BreakPunch = { type: "break_start" | "break_end"; timestamp: string };

export function formatBreakSpans(punches: BreakPunch[], timeZone: string) {
  const spans: Array<{ start: string; end: string }> = [];
  let openStart: string | undefined;
  for (const punch of [...punches].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))) {
    if (punch.type === "break_start") {
      if (openStart) spans.push({ start: formatReportTime(openStart, timeZone), end: "Sin registro" });
      openStart = punch.timestamp;
    } else if (openStart) {
      spans.push({ start: formatReportTime(openStart, timeZone), end: formatReportTime(punch.timestamp, timeZone) });
      openStart = undefined;
    }
  }
  if (openStart) spans.push({ start: formatReportTime(openStart, timeZone), end: "Sin registro" });
  return {
    starts: spans.map((span) => span.start).join("; ") || "No aplica",
    ends: spans.map((span) => span.end).join("; ") || "No aplica",
  };
}

export function csvCell(value: unknown) {
  return `"${String(value ?? "").replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`;
}

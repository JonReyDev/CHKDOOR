export type MovementType = "in" | "out" | "break_start" | "break_end";

export function checkConfirmation(name: string, type: MovementType, timestamp: string, timeZone: string) {
  const label = { in: "entrada", out: "salida", break_start: "pausa", break_end: "reanudación" }[type];
  const time = new Date(timestamp).toLocaleString("es-MX", {
    timeZone, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  return `✅ ${name}, tu ${label} quedó registrada a las ${time}.`;
}

export const commandHelp = "No se registró ningún movimiento. Para registrar tu jornada, envía ENTRADA, SALIDA, PAUSA o REANUDAR. Usa PAUSA LIBRE solo si puedes salir y disponer libremente de ese tiempo. Para solicitar vacaciones envía VACACIONES; te pediremos las fechas y quedará pendiente de aprobación. Para ver tus registros envía MIS REGISTROS. Para pedir una aclaración envía ACLARAR y para pedir una corrección envía CORREGIR; puedes hacerlo dentro de los 15 días siguientes a la marcación. Para dejar de recibir mensajes de este negocio por WhatsApp, envía BAJA. Para ayuda humana, contacta al administrador de tu empresa, quien puede escalar tu caso al soporte de CHKDor.";

export interface WorkerRecordEntry {
  type: MovementType;
  timestamp: string;
  source?: string;
  corrected?: boolean;
}

const movementLabels: Record<MovementType, string> = {
  in: "Entrada", out: "Salida", break_start: "Inicio de pausa", break_end: "Fin de pausa",
};

export function formatWorkerEntry(entry: WorkerRecordEntry, timeZone: string) {
  const when = new Date(entry.timestamp).toLocaleString("es-MX", {
    timeZone, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  return `${movementLabels[entry.type]} · ${when}${entry.corrected ? " (corregido)" : ""}`;
}

export function formatWorkerRecords(
  entries: WorkerRecordEntry[], timeZone: string, numbered = false,
) {
  if (!entries.length) return "No tienes registros en ese periodo.";
  return entries.map((entry, index) =>
    `${numbered ? `${index + 1}. ` : "• "}${formatWorkerEntry(entry, timeZone)}`).join("\n");
}

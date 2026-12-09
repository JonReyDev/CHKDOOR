export type MovementType = "in" | "out" | "break_start" | "break_end";

export function checkConfirmation(name: string, type: MovementType, timestamp: string, timeZone: string) {
  const label = { in: "entrada", out: "salida", break_start: "pausa", break_end: "reanudación" }[type];
  const time = new Date(timestamp).toLocaleString("es-MX", {
    timeZone, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  return `✅ ${name}, tu ${label} quedó registrada a las ${time}.`;
}

export const commandHelp = "No se registró ningún movimiento. Para registrar tu jornada, envía ENTRADA, SALIDA, PAUSA o REANUDAR. Usa PAUSA LIBRE solo si puedes salir y disponer libremente de ese tiempo. Para solicitar vacaciones envía VACACIONES; te pediremos las fechas y quedará pendiente de aprobación. Para dejar de recibir mensajes de este negocio por WhatsApp, envía BAJA. Para ayuda humana, contacta al administrador de tu empresa, quien puede escalar tu caso al soporte de CHKDor.";

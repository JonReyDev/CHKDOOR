import type { ClockEntry } from "@/lib/supabase";

export const movementLabels: Record<ClockEntry["type"], string> = {
  in: "Entrada",
  out: "Salida",
  break_start: "Inicio de pausa",
  break_end: "Fin de pausa",
};

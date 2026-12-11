export function parseAttendanceCommand(text: string): { type: 'in' | 'out' | 'break_start' | 'break_end'; breakPaid: boolean } | null {
  const command = text.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/[.!¡?¿]+$/g, '');
  if (/^(entrada|marcar entrada|registrar entrada|check.?in|inicio|llegue|ya llegue|entre|ya entre)$/.test(command)) return { type: 'in', breakPaid: true };
  if (/^(salida|marcar salida|registrar salida|check.?out|fin|me voy|salgo|sali|ya sali|hasta luego|adios|chao)$/.test(command)) return { type: 'out', breakPaid: true };
  if (/^(pausa|comida|descanso|pausa libre)$/.test(command)) return { type: 'break_start', breakPaid: command !== 'pausa libre' && command !== 'comida' };
  if (/^(reanudar|regreso|fin pausa|fin de pausa)$/.test(command)) return { type: 'break_end', breakPaid: true };
  return null;
}

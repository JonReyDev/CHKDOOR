type MetaError = { code?: unknown; message?: unknown; title?: unknown; error_data?: { details?: unknown } };

function metaErrors(errors: unknown): MetaError[] {
  return Array.isArray(errors) ? errors.filter((error): error is MetaError => typeof error === 'object' && error !== null) : [];
}

export function deliveryErrorCode(errors: unknown): number | undefined {
  return metaErrors(errors).map((error) => error.code).find((code): code is number => typeof code === 'number');
}

export function immediateDeliveryRetryAllowed(errors: unknown): boolean {
  const code = deliveryErrorCode(errors);
  return code !== 131049 && code !== 131042;
}

export function explainDeliveryFailure(errors: unknown): string {
  const code = deliveryErrorCode(errors);
  if (code === 131049) return 'Meta limitó la entrega de esta plantilla a este destinatario (código 131049). No reintentes inmediatamente. Revisa la categoría de la plantilla en WhatsApp Manager y espera antes de volver a intentar; Meta no garantiza un plazo de desbloqueo. El empleado sigue registrado; la bienvenida no es necesaria para registrar su asistencia.';
  if (code === 131042) return 'Meta rechazó la entrega por un problema de pagos de WhatsApp Business (código 131042). Revisa y configura el método de pago de esa cuenta en Meta antes de volver a intentar.';
  if (code === 131037) return 'Meta exige aprobar el nombre visible del número remitente (código 131037).';
  const first = metaErrors(errors)[0];
  const details = [...new Set([first?.message, first?.title].filter((text): text is string => typeof text === 'string' && text.trim().length > 0).map((text) => text.trim()))];
  if (code !== undefined) details.push(`código ${code}`);
  return `WhatsApp no pudo entregar el mensaje.${details.length ? ` ${details.join(' — ')}` : ' Revisa el estado del mensaje en Meta.'}`;
}

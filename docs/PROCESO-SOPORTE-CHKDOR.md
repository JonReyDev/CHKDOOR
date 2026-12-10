# Proceso de soporte de CHKDor

**Estado:** borrador operativo basado en el producto y la documentación del repositorio. Describe lo que está implementado o documentado; no acredita que exista un equipo de soporte, un canal de atención o un SLA activo.

## 1. Alcance y límites actuales

CHKDOR ofrece una ruta de ayuda humana en WhatsApp: la persona trabajadora contacta al administrador de su empresa y este puede escalar el caso al soporte de CHKDor. El producto no documenta una mesa de ayuda central, correo o teléfono de soporte, horarios, responsable de guardia ni tiempos de respuesta. Esos datos deben definirse antes de prometer atención a clientes.

No enviar al soporte contraseñas, tokens, códigos de verificación, CLABE, datos bancarios completos, datos personales de empleados ni capturas con información sensible. Para investigar un caso, pedir el identificador de empresa y del evento, la hora aproximada y una descripción redactada.

## 2. Atención a trabajadores

1. La persona envía `ENTRADA`, `SALIDA`, `PAUSA` o `REANUDAR` al número de WhatsApp de su empresa.
2. Si el mensaje no se reconoce, la respuesta de ayuda explica los comandos y dirige a la persona con el administrador de su empresa. El administrador es el primer nivel de atención y puede escalar a CHKDor.
3. Si no llega una confirmación, el administrador revisa el movimiento en Registros antes de pedir que se vuelva a enviar. Un mensaje sin confirmación no demuestra por sí solo que el movimiento no se guardó; las repeticiones del evento se deduplican.
4. Si la persona solicita dejar de recibir mensajes, `BAJA` registra el bloqueo global del teléfono y evita respuestas y mensajes proactivos posteriores. La asistencia entrante puede seguir registrándose. Si se desea reanudar mensajes, el administrador debe registrar nuevo consentimiento explícito, conservando su evidencia.
5. Si el problema es una solicitud de vacaciones, el administrador revisa y decide la solicitud en Incidencias; una solicitud pendiente no equivale a aprobación.

**No definido:** canal para contactar al administrador de la empresa, horario y plazo de respuesta.

## 3. Alta y configuración de una empresa

1. El propietario crea la cuenta y la empresa, confirma su correo y configura zona horaria, empleados y horarios.
2. Antes de enviar WhatsApp, la empresa obtiene consentimiento explícito por un medio válido e incorpora en el expediente del empleado la fecha y referencia de la evidencia. La importación de empleados no concede consentimiento.
3. El administrador configura el webhook, remitente, token de servidor y plantillas aprobadas en Meta. No copiar credenciales a tickets, chat, navegador ni repositorio.
4. Se prueba el flujo con un número permitido por Meta y un empleado de prueba con consentimiento. Verificar entrada, salida, confirmación y movimiento en el panel.
5. `launch-readiness` puede comprobar la legibilidad de ciertos valores de configuración, sin enviar mensajes ni cobrar. Su resultado no acredita entrega de WhatsApp, aprobación de plantillas, suscripción de eventos, depósito SPEI ni disponibilidad continua.

**No definido:** checklist firmado por el cliente, capacitación, responsable de alta y criterio de salida del piloto.

## 4. Solicitud y soporte de suscripción/pago

El cobro actual es manual por SPEI; no hay cobro automático para nuevas contrataciones.

1. El propietario solicita Básico o Empresa desde Configuración. Una solicitud no activa el servicio.
2. El administrador de plataforma revisa la solicitud y configura o verifica los datos bancarios. Solo tras autorizar y compartir los datos, el cliente puede consultarlos.
3. El cliente transfiere y comparte comprobante y clave de rastreo por el canal acordado fuera de la aplicación.
4. El administrador verifica el abono directamente en la cuenta bancaria. Una captura o comprobante sin abono confirmado no es pago acreditado.
5. El administrador registra importe, plan, cupo y referencia. La base valida autorización, importe, cupo y duplicados; la confirmación activa el periodo y deja un historial administrativo.

**No definido:** canal externo para comprobantes, horarios de conciliación, recibo/factura, política de pagos erróneos, cancelación de suscripciones manuales, reembolsos y plazo de renovación. Mercado Pago está desactivado para nuevas contrataciones; la interfaz no cancela autorizaciones externas históricas.

## 5. Diagnóstico de incidencias técnicas

1. Registrar empresa afectada, pantalla/función, hora y zona horaria, acción realizada, resultado esperado/obtenido e identificador del evento. Usar datos anonimizados.
2. Clasificar: acceso/cuenta; configuración de empresa; WhatsApp o consentimiento; asistencia/horarios; pago/activación; disponibilidad o exportación.
3. Para WhatsApp, comprobar primero consentimiento y baja, remitente y plantillas configurados, suscripción de webhook y estado del mensaje. Revisar la entrega antes de volver a enviar. Ante timeout o resultado ambiguo, no repetir automáticamente; confirmar el estado para evitar duplicados.
4. Para incidencias de asistencia, verificar zona horaria, empleado activo, turno, periodo de tolerancia y si el movimiento aparece en Registros. Corregir o anular solo mediante el flujo trazable, con motivo.
5. Para pagos, comprobar solicitud, abono bancario, referencia, periodo y registro administrativo. No solicitar ni incluir datos bancarios completos en el ticket.
6. Si no se puede resolver, preservar identificadores y errores seguros para escalar al responsable técnico/plataforma. No prometer restablecimiento ni reintentar un envío o pago cuyo resultado sea incierto.

**No definido:** responsable técnico de guardia, alertas, herramienta de tickets, canal de incidentes, severidades, SLA, comunicación de interrupciones, respaldos y procedimiento de recuperación probado.

## 6. Registro mínimo recomendado (pendiente de implantar)

Mantener un registro de casos con: ID de caso; empresa; categoría; fecha/hora de recepción; prioridad; responsable; resumen sin datos sensibles; identificadores técnicos; acciones y decisiones; estado; siguiente actualización; fecha de cierre y causa. Las prioridades y tiempos de respuesta deben aprobarse y publicarse antes de ofrecer un SLA.

## Fuentes del repositorio

- `docs/COBROS-MANUALES-SPEI.md`
- `docs/ADMINISTRACION-PLATAFORMA.md`
- `docs/REGISTRO-EMPRESAS.md`
- `docs/PROGRAMADOR-INCIDENCIAS.md`
- `docs/JORNADAS.md`
- `docs/VACACIONES-WHATSAPP.md`
- `src/views/WhatsAppSetupView.tsx`
- `supabase/functions/_shared/whatsapp-responses.ts`

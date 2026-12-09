# Solicitudes de vacaciones por WhatsApp

El trabajador envía **VACACIONES** desde su teléfono registrado y activo. El receptor le pide primero la fecha de inicio y después la fecha de término, ambas en `DD/MM/AAAA`. También puede enviar directamente `VACACIONES 16/11/2026 AL 20/11/2026`, sustituyendo las fechas por las que solicita; se admite igualmente `AAAA-MM-DD`. Se validan las fechas reales, el orden y un máximo de 366 días naturales por solicitud, incluyendo inicio y término. No se calculan saldos ni se aprueba automáticamente ningún derecho o periodo.

Las confirmaciones y demás respuestas por WhatsApp solo se envían cuando existe consentimiento explícito registrado por un administrador, junto con la referencia de la evidencia obtenida por otro medio. **BAJA** retira el consentimiento para el número en todas las empresas. **CANCELAR** solo termina la captura de vacaciones en curso y no sustituye la baja de WhatsApp ni retira una solicitud ya enviada. No se calculan saldos ni se aprueba automáticamente ningún derecho o periodo.

Si el teléfono está activo en varias empresas, el trabajador debe indicar el código en **cada mensaje**, por ejemplo `VACACIONES #A1B2C3D4`, `16/11/2026 #A1B2C3D4` y `20/11/2026 #A1B2C3D4`. El código real aparece en Empleados; el del ejemplo es ilustrativo. Una empresa no puede apropiarse de la conversación de otra porque la captura está vinculada al perfil, empresa y teléfono verificados.

La captura caduca después de 30 minutos sin avanzar. `CANCELAR`, con el código cuando corresponda, termina solamente la captura: no retira solicitudes ya enviadas ni cambia decisiones del administrador. Se puede reiniciar con VACACIONES. Los mensajes de checada siguen funcionando durante una captura.

Cuando están completas las fechas, una sola transacción registra todo el periodo como incidencias de vacaciones **pendientes**, con origen WhatsApp e identificador del evento original. Si existe una incidencia de vacaciones en alguna de las fechas, no se inserta un periodo parcial ni se sobrescriben decisiones previas. El trabajador recibe una confirmación que indica expresamente que falta autorización. Un fallo al enviar la confirmación no borra la solicitud ni provoca reenvíos automáticos ambiguos.

En Incidencias, el administrador de la empresa usa **Aprobar periodo** o **Rechazar periodo**. La decisión se aplica atómicamente a todas las fechas y registra quién revisó y cuándo. Al aprobar se cubren faltas abiertas correspondientes y se cancelan sus avisos todavía pendientes. Mientras la solicitud está pendiente, o si se rechaza, no justifica faltas. Las decisiones no se pueden sobrescribir desde una pantalla obsoleta ni aplicarse parcialmente desde un cliente antiguo. Se conserva la visualización por fecha para reportes y consulta.

Este flujo utiliza las funciones de incidencias del paquete Empresa y los accesos equivalentes ya concedidos. Si el acceso está suspendido o no incluye incidencias, se indica al trabajador que contacte a su administrador. Los permisos, incapacidades y otros tipos conservan su captura administrativa; este cambio habilita únicamente vacaciones por mensaje.

## Operación y verificación

Aplicar `20261108120000_whatsapp_vacation_requests.sql` y desplegar `whatsapp-webhook`, `attendance-maintenance` y el frontend. La detección de faltas y el tablero deben reconocer las vacaciones aprobadas de origen WhatsApp igual que las manuales.

Las funciones de captura y sus estados solo son accesibles al servidor. El endpoint mantiene la verificación de firma de Meta y deduplicación por evento. Las funciones de revisión exigen sesión, rol administrativo en esa empresa y acceso vigente a incidencias. Ningún mensaje del trabajador ejecuta una aprobación.

`tests/vacation-requests.sql` valida conversaciones, fechas, expiración, duplicados, cruces de empresas, permisos, procedencia, aprobación y rechazo completos. `tests/webhook-vacations.test.mjs` comprueba las respuestas y fallos del receptor sin enviar mensajes reales ni crear solicitudes en producción. La entrega real depende de Meta; aceptar un mensaje no acredita su entrega. La decisión del administrador se consulta y comunica por los canales habituales; este cambio no añade un aviso automático de resolución fuera de la ventana de conversación de WhatsApp.

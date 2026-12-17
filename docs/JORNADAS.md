# Registro de jornadas — 25 de octubre de 2026

## Funciones implementadas

- `src/lib/jornada.ts` es el cálculo común de Dashboard y Reportes.
- Periodos consultados con paginación; los cálculos incluyen el comienzo de la semana y el día anterior para no truncar jornadas nocturnas.
- Reportes permite elegir día, semana (lunes a domingo), quincena calendario (1–15 o 16–fin de mes) o un rango manual. El reporte diario muestra colaborador, entrada-salida, tiempo transcurrido y descanso no computable por tramo; cada par entrada-salida tiene su propia fila. Los resúmenes semanales y quincenales muestran horas efectivamente trabajadas, ordinarias y extras por empleado; las jornadas incompletas se muestran aparte y no se suman a las horas efectivas.
- Límite ordinario semanal gradual (2026: 48 h; 2027: 46; 2028: 44; 2029: 42; 2030+: 40).
- Clasificación por tiempo trabajado: diurna 8 h, mixta 7.5 h, nocturna 7 h desde 3.5 h nocturnas. Los segmentos de una jornada nocturna que cruzan lunes se acumulan en su semana correspondiente.
- Horas ordinarias limitadas por turno, máximo diario y máximo semanal, sin contar dos veces los excesos. Extras dobles y triples según acumulado semanal y año (9/9/10/11/12 h dobles, 2026–2030). Alertas por excesos diarios/semanales y días con tiempo extraordinario.
- La autorización administrativa nunca elimina ni modifica el tiempo trabajado.
- Los intervalos reales `break_start`/`break_end` con `break_paid=false` detienen el conteo mientras la pausa está abierta. `COMIDA` y `PAUSA LIBRE` inician pausas no computables; `PAUSA` y `DESCANSO` cuentan por defecto como tiempo trabajado.
- Turnos con versiones y fecha de aplicación. Asignaciones por empleado y periodos sin solapamiento. Si hay varios turnos posibles y no hay asignación, se advierte y no se adivina el turno a partir de la llegada.
- Las simulaciones históricas están identificadas mediante `is_demo`; no entran en reportes ni tarjetas. El simulador de Configuración solo utiliza memoria del navegador. Los ejemplos de desarrollo están en `fixtures/` y no se importan en la aplicación.

## Correcciones y auditoría

En Asistencia, selecciona la empresa y registra un movimiento o usa **Corregir / anular**. Toda captura manual exige motivo. El servidor registra el autor de la sesión, la fecha de captura y la referencia al original.

`clock_entries` es un registro de solo anexado: los triggers impiden UPDATE y DELETE, incluso en peticiones que evitan la interfaz. La vista `effective_clock_entries` excluye registros sustituidos y anulaciones, sin destruir el original. Las correcciones concurrentes del mismo original no pueden producir dos sucesores.

**Historial** muestra la cadena de movimientos. Configuración contiene el historial de cambios de empresa, turnos, empleados, asignaciones, revisiones, incidencias y vinculaciones de cuentas, con valores anteriores/nuevos y autor. Las revisiones de horas extras vuelven a pendiente tras movimientos o cambios de configuración que afectan su base de cálculo.

Las incidencias históricas sin centro se muestran en **Incidencias** para asignar o corregir su centro con un motivo basado en evidencia. No se asigna automáticamente el centro actual. El trigger valida el motivo y el historial conserva usuario, fecha y valores anterior/nuevo. La migración es `20261202090000_audited_incident_work_center_assignment.sql`.

El historial empieza con esta migración. Los registros existentes no reciben autores inventados ni se reconstruyen versiones anteriores que no se habían conservado. Las versiones iniciales de los turnos son una línea base del estado encontrado.

## Acceso del trabajador

Se retiró el acceso de trabajadores a la aplicación: la ruta anterior `/mi-jornada`, el alta de cuentas vinculadas y sus RPC/políticas se deshabilitan con la migración `20261201230000_remove_worker_journey_access.sql`. Las respuestas históricas se conservan para consulta administrativa en Reportes.

Consulta y aclaración/corrección del trabajador (Disposición Sexta, DOF 16/12/2026): por WhatsApp, con la identificación individual por número ya existente y código de empresa si el teléfono está en varias. `MIS REGISTROS` lista las marcaciones propias de los últimos 15 días (`MIS REGISTROS DD/MM/AAAA` consulta una fecha). `ACLARAR` y `CORREGIR` abren una captura guiada: elegir el registro de los últimos 15 días, indicar cómo debe quedar (fecha/hora, movimiento o `ANULAR`) y el motivo. La ventana de 15 días desde la marcación se valida en servidor al elegir y al enviar; fuera de plazo no se crea solicitud. La solicitud queda pendiente en Asistencia → «Aclaraciones y correcciones del trabajador»; el administrador aprueba o rechaza con nota. Aprobar una corrección anexa un registro nuevo que sustituye o anula al original con autor y motivo: el original nunca se borra ni se edita. Migración: `20261217130000_worker_record_requests.sql` (aplicarla en Supabase antes de publicar el frontend y redesplegar el webhook `whatsapp-webhook`).

## WhatsApp

- `ENTRADA` y `SALIDA`: inicio y cierre.
- `COMIDA`: pausa no computable; el tiempo deja de sumarse hasta `REGRESO`, `REANUDAR` o `FIN PAUSA`.
- `PAUSA` / `DESCANSO`: pausa computable por defecto.
- `PAUSA LIBRE`: pausa no computable, solo cuando la persona puede salir y disponer libremente de ese periodo.
- `REGRESO` / `REANUDAR` / `FIN PAUSA`: cierre de la pausa; el tiempo vuelve a sumarse hasta `SALIDA`.
- `MIS REGISTROS`, `ACLARAR`, `CORREGIR`: consulta de registros propios y solicitud de aclaración/corrección dentro de los 15 días siguientes a la marcación; queda pendiente de revisión del administrador.

El simulador y el webhook comparten el intérprete. Un comando desconocido no produce una checada. Los eventos reales exigen el identificador único de Meta; sus reintentos no duplican el movimiento. Las peticiones sin firma HMAC-SHA256 válida no llegan a la base de datos. El estado de recepción no acredita por sí solo que Meta haya entregado la confirmación al teléfono.

## Verificación y despliegue

- `npm test`: 22 pruebas sobre límites graduales, turnos, pausas, medianoche, datos de ejemplo y firma/reintentos del webhook.
- `npm run typecheck`, `npm run lint`, `npm run build`.
- `tests/journey-integrity.sql`: pruebas de inmutabilidad, autores, acceso administrativo, asignaciones y revocación del acceso de trabajadores con datos ficticios. Ejecutar únicamente dentro de BEGIN/ROLLBACK.
- Migración aplicada: `20261024210000_journey_integrity_and_worker_review`.
- Pendiente de aplicar en Supabase: `20261201230000_remove_worker_journey_access.sql`.
- Webhook `whatsapp-webhook` actualizado. Se comprobó un 401 remoto ante una petición sin firma.
- La interfaz desplegada anteriormente incluía `/mi-jornada`; la ruta queda retirada en el código local y debe volver a desplegarse para que el cambio esté activo en producción.

## Alcance normativo

Fuentes oficiales revisadas:

- Decreto DOF de 1 de mayo de 2026: https://dof.gob.mx/nota_detalle_popup.php?codigo=5786537
- Ley Federal del Trabajo, arts. 58–68, 132 XXXIV y transitorios: https://www.diputados.gob.mx/LeyesBiblio/pdf/LFT.pdf

Las reglas implementadas son controles operativos para esos supuestos. No constituyen certificación STPS ni un motor completo de nómina. No calculan impuestos, primas dominicales, trabajo en descansos/festivos, convenios especiales o excepciones sectoriales. Las reglas administrativas futuras deben revisarse antes de prometer cumplimiento integral. La identificación telefónica o por correo no es identificación biométrica. Una auditoría en base de datos tampoco equivale a almacenamiento WORM frente al propietario de la infraestructura.


## Respuestas de WhatsApp

La portada y el webhook comparten el formato de confirmación de entrada, salida y pausas. La demostración usa datos de ejemplo y no muestra saldos de vacaciones ni totales de horas no calculados.

Para un empleado activo identificado, los mensajes de texto no reconocidos reciben una guía de comandos solo si existe consentimiento de WhatsApp vigente; no generan checadas. `whatsapp_help_receipts` reserva el ID de Meta antes de intentar esa respuesta para evitar duplicados, incluso con reintentos concurrentes. Se realiza un intento por evento: un envío rechazado o de resultado incierto no se reenvía automáticamente. El consentimiento lo registra un administrador después de obtenerlo por otro medio y conservar su evidencia. `BAJA`, `STOP` y equivalentes bloquean mensajes para ese número en todas las empresas, sin impedir que la persona envíe movimientos; la reactivación requiere registrar un nuevo consentimiento. Números sin empleado asociado y contenido sin texto no reciben esta guía.

Las confirmaciones aceptadas se guardan en `whatsapp_outbound_messages` con empresa, empleado, destinatario y acción (`in`, `out`, `break_start`, `break_end`, `help`). Los estados posteriores de Meta se enlazan por ID. Un rechazo al enviar la confirmación no elimina la checada guardada. Aceptado por Meta no significa entregado; si falla el seguimiento se registra en logs y en el resultado del webhook.

Los rechazos inmediatos de respuestas se guardan también en `whatsapp_reply_failures`, con ID del evento entrante, empresa, empleado, acción y códigos de error. No se guardan tokens ni el texto del mensaje de error de Meta. Los administradores pueden ver los últimos cinco rechazos en Configuración → Conexión con WhatsApp → Respuestas que no pudieron enviarse. Este diagnóstico solo cubre intentos posteriores a su despliegue; no recupera rechazos históricos. Un fallo de red puede dejar el resultado incierto, por lo que no se reenvía automáticamente la confirmación.

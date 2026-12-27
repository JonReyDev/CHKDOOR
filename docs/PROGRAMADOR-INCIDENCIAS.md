# Programación de incidencias

Supabase Cron invoca `attendance-maintenance` cada cinco minutos mediante `pg_net`. GitHub Actions queda como recuperación manual, sin un cron competidor.

El mismo proceso envía recordatorios de entrada: al primer tick después de los 15 minutos del inicio del turno, si no existe una entrada efectiva ese día. Requiere asignación de turno activa y consentimiento de WhatsApp; respeta las bajas globales. La tabla privada `check_in_reminder_jobs` reclama cada empleado y fecha una sola vez. Los fallos o tiempos ambiguos quedan registrados y no se reenvían automáticamente.

El recordatorio reutiliza `WHATSAPP_INCIDENT_TEMPLATE` y su configuración existente de variables (`WHATSAPP_INCIDENT_TEMPLATE_PARAMETER_NAMES`): nombre, tipo “Entrada omitida” y fecha/hora programada. No requiere una plantilla nueva en Meta. La cola de incidencias cancela el aviso pendiente de “Entrada omitida” para evitar mandar dos mensajes.

Aplica la migración `20261224120000_whatsapp_check_in_reminders.sql` y despliega de nuevo `attendance-maintenance`. No se necesita cambiar el webhook ni la función de bienvenida.

## Configuración

La migración `20261114220000_attendance_scheduler.sql` instala las extensiones disponibles de Supabase y define funciones de administración restringidas a `service_role`. Los clústeres PostgreSQL locales sin estas extensiones pueden verificar el resto del esquema, pero no simulan la red ni el reloj de Cron.

Desde una sesión de servidor, llamar a `configure_attendance_scheduler(project_url, server_key)` con la URL del proyecto y su clave `sb_secret_…`. La clave se almacena cifrada en Vault. No incluirla en migraciones, frontend, capturas, historial de terminal ni logs. Al rotar la clave, volver a configurar el programador. El nombre del trabajo es `chkdoor-attendance-maintenance`; el comando Cron contiene solo una llamada SQL, nunca el secreto.

Cada franja de cinco minutos admite una única petición de este programador. La función de mantenimiento conserva además sus comprobaciones de revisión y reclamación de mensajes para evitar duplicados. Un fallo no se interpreta como éxito ni se reenvía un WhatsApp ambiguo de forma automática.

## Verificación

`attendance_scheduler_health()` y `launch-readiness` muestran la programación activa y las últimas veinte invocaciones, sin credenciales. La tabla privada `attendance_schedule_dispatches` conserva treinta días de franjas, estado HTTP y errores de transporte; el siguiente tick conserva los resultados antes de que caduque la caché de `pg_net`.

Comprobar al menos dos invocaciones consecutivas con HTTP 200 separadas por cinco minutos, y revisar que no existan fallos o invocaciones sin respuesta. La ejecución depende de la disponibilidad de Supabase, PostgreSQL y la función; no constituye una garantía absoluta de puntualidad.

Si falta una ejecución o hay errores HTTP, revisar el historial del trabajo en Supabase Cron, el estado de la función y la validez del secreto guardado. No compartir la vista descifrada de Vault. El workflow manual permite operar durante una incidencia, siempre revisando el resultado y sin iniciar dos procesos a ciegas.

Fuente: [Programar Edge Functions — Supabase](https://supabase.com/docs/guides/functions/schedule-functions).

# Resumen diario por correo

La configuración por empresa está en **Configuración → Resumen diario por correo**. Un cron de Supabase consulta cada hora qué empresas están habilitadas y envía el resumen a la hora local indicada.

## Activación de envío

El envío usa Resend. Configura estos secretos en el proyecto Supabase:

- `RESEND_API_KEY`: API key de Resend para el dominio remitente verificado.
- `DAILY_REPORT_FROM`: remitente verificado, por ejemplo `CHKDor <reportes@tu-dominio.mx>`.

Guarda en Supabase Vault el URL del proyecto con el nombre `chkdor_project_url` y la clave API secreta (`sb_secret_...`) con el nombre `chkdor_secret_key`. El cron la envía como `apikey` y la función Edge valida el modo `secret`. No pongas estos valores en el repositorio ni en el frontend.

Después de aplicar la migración `20261203130000_daily_report_emails.sql`, despliega la función `daily-report-email` y configura `RESEND_API_KEY` y `DAILY_REPORT_FROM` con `supabase secrets set`. En Vault, guarda una vez la URL y la clave secreta del proyecto usando `vault.create_secret`. Si Resend no está configurado, la función responde con error y no envía correos. Cada empresa tiene como máximo un envío por fecha local, y el estado queda en `daily_report_email_deliveries`.

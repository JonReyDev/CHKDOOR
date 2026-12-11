# Suscripciones recurrentes con Mercado Pago

## Configuración

Guarda estos valores como secretos de Supabase (no en variables `VITE_` ni en archivos versionados):

- `MERCADOPAGO_ACCESS_TOKEN`: token de acceso de la aplicación Mercado Pago.
- `MERCADOPAGO_WEBHOOK_SECRET`: secreto de firma de notificaciones configurado en Mercado Pago.
- `BILLING_APP_URL`: URL pública de CHKDor, por ejemplo `https://chkdor.web.app`.

La URL pública del webhook es `https://<PROJECT_REF>.supabase.co/functions/v1/billing-webhook`. Suscribe los eventos de suscripción (`subscription_preapproval`, `subscription_authorized_payment`) y pagos (`payment`) y configura el secreto de firma correspondiente.

## Flujo

El propietario acepta los documentos vigentes y pulsa **Continuar con Mercado Pago** en Configuración. La Edge Function verifica el rol, reserva un único contrato pendiente en la base y crea o recupera la autorización recurrente mensual. El usuario autoriza el medio de pago en la página segura de Mercado Pago. La primera factura aprobada activa el periodo; las siguientes renovaciones se concilian desde el webhook y `billing-maintenance`.

Las solicitudes SPEI históricas permanecen disponibles para revisión administrativa. No se crea una nueva solicitud SPEI desde el flujo de contratación.

## Despliegue

Aplica las migraciones pendientes en orden, incluida `20261210130000_restore_mercadopago_checkout.sql`. Despliega `billing-checkout`, `billing-webhook`, `billing-maintenance` y `launch-readiness`. Configura los secretos antes de probar el checkout. `billing-maintenance` puede ejecutarse manualmente desde el workflow de GitHub Actions para recuperar notificaciones perdidas; Mercado Pago procesa directamente los cargos recurrentes.

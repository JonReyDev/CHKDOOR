# Suscripciones de CHKDOOR con Mercado Pago

La interfaz en Configuración → Suscripción y pagos permite al propietario contratar Básico ($29 MXN por colaborador al mes, máximo 25) o Empresa ($45 MXN), continuar una autorización pendiente, consultar el estado y cancelar la renovación. Corporativo sigue requiriendo cotización y activación asistida; no tiene checkout automático. Los cambios de plan o cantidad se realizan tras cancelar y terminar el periodo vigente; esta versión no calcula prorrateos.

El precio se calcula en PostgreSQL. El navegador no decide importes ni vigencias. Una autorización de tarjeta o el retorno del checkout **no activan acceso**: un webhook con firma válida consulta la factura y el pago en Mercado Pago antes de registrar un periodo mensual. Los duplicados usan el ID de pago y una versión temporal para no aplicar eventos obsoletos. Reembolsos y contracargos revocan ese pago; cancelar la renovación conserva el periodo pagado. Un reembolso parcial también revoca el periodo y requiere revisión comercial.

Las empresas existentes en el momento de la migración conservan acceso. Su primer pago verificado termina esa excepción. Las nuevas pueden preparar empleados y horarios dentro de la cantidad solicitada; iniciar jornadas requiere pago vigente. Se permiten salidas y pausas para terminar jornadas abiertas y se conserva el historial. Incidencias, revisiones y horas extras tienen controles en servidor, además de su acceso en la interfaz. Los movimientos simulados no otorgan servicio real ni se incluyen en los cálculos.

## Activación

1. Aplicar `20261106010000_billing.sql` y desplegar `billing-checkout`, `billing-webhook`, `billing-maintenance`, `launch-readiness`, `attendance-maintenance`, `whatsapp-webhook` y `whatsapp-send-welcome`. `whatsapp-launch-test` es una utilidad adicional protegida con clave de servidor para una bienvenida a un contacto de pruebas explícito, sin crear empleados ni movimientos.
2. En Mercado Pago Developers → Tus integraciones, usar una aplicación del vendedor en México con acceso a Suscripciones. Obtener sus credenciales y configurar Webhooks con los eventos **Pagos** y **Planes y suscripciones**. URL:
   `https://nhabzwieoutwvdoqqxzf.supabase.co/functions/v1/billing-webhook`
3. Guardar `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` y `BILLING_APP_URL` como secretos de Supabase. La plantilla está en `supabase/.env.billing.example`; el archivo con valores reales debe quedar fuera del repositorio. No se requiere clave pública en el navegador porque el checkout se aloja en Mercado Pago. Separar pruebas y producción en proyectos y aplicaciones distintos.
4. Publicar el frontend. El retorno al sitio debe coincidir con `BILLING_APP_URL`; el valor inicial previsto es `https://chkdor.web.app`.
5. Ejecutar el workflow **Verificar lanzamiento**. No envía WhatsApp ni revela secretos; comprueba presencia de configuración, acceso al remitente y desafío del webhook. Presencia de secretos no certifica el cobro.
6. Probar en un entorno de pruebas: autorización y pago aprobado, renovación, firma inválida, pago rechazado, cancelación y contracargo. Comprobar que otra empresa y otro rol no puedan administrar la suscripción. Los tests locales no reemplazan estas pruebas del proveedor.
7. Tras validar credenciales y webhooks, establecer `BILLING_ENABLED=true` en las variables de GitHub Actions para activar la conciliación horaria. Usa los secretos de servidor ya existentes. El botón Actualizar estado también concilia. El vencimiento se calcula en la base y no depende de que el programador se ejecute puntualmente.

## Resultados ambiguos

La reserva se realiza bajo un bloqueo de empresa, con una sola suscripción abierta. Si una creación se interrumpe, queda en `creating`; Actualizar estado la busca por `external_reference`. No se repite ciegamente un POST que podría haber creado un cobro. Si Mercado Pago confirma que no existe ningún contrato para esa referencia, un operador puede marcar exclusivamente esa reserva como `failed` en el editor SQL. Nunca hacerlo sin verificar el resultado en Mercado Pago.

No modificar `billing_payments` para simular ventas en producción. Los estados de `organization_registrations` son seguimiento comercial y no prueban un pago. Para Corporativo debe definirse y verificarse primero el contrato comercial y su mecanismo de activación antes de ofrecer alta automática.

Fuentes: [suscripción con pago pendiente](https://www.mercadopago.com.mx/developers/es/docs/subscriptions/integration-configuration/subscription-no-associated-plan/pending-payments), [validación de Webhooks](https://www.mercadopago.com.mx/developers/es/docs/subscriptions/additional-content/your-integrations/notifications/webhooks), [facturas recurrentes](https://www.mercadopago.com.mx/developers/es/reference/online-payments/subscriptions/get-authorized-payment/get).

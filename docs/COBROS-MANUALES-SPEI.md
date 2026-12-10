# Suscripciones con autorización y pago manual SPEI

SPEI permanece como alternativa al cobro recurrente de Mercado Pago. Una organización no puede mantener simultáneamente una solicitud SPEI pendiente/autorizada y una nueva suscripción recurrente de Mercado Pago.

1. El propietario elige Básico ($29 MXN por colaborador/mes, hasta 25) o Empresa ($45 MXN) y pulsa **Solicitar suscripción** en Configuración. Corporativo se cotiza por separado. Solicitar no activa el servicio.
2. El administrador de plataforma revisa la solicitud en `/plataforma`. Configura la cuenta receptora (banco, beneficiario, CLABE e instrucciones para enviar el comprobante). Solo ese rol puede cambiar los datos bancarios.
3. Al pulsar **Autorizar y compartir datos SPEI**, la empresa puede consultar los datos de pago en Configuración. No se envían mensajes de WhatsApp ni correos automáticos; el administrador puede compartirlos por su canal habitual. La autorización todavía no concede acceso.
4. El cliente transfiere y comparte su comprobante y clave de rastreo por el canal indicado. El administrador comprueba el abono en banco y registra importe, clave de rastreo, plan y cupo en **Registrar pago recibido**. Una captura o una solicitud comercial no acredita el pago.
5. La base verifica el rol de plataforma, solicitud autorizada, empresa, cupo, importe y referencia no duplicada. El pago activa un mes de servicio; la renovación del mismo plan/cupo se suma al último periodo pagado, incluso si hay meses prepagados. Los cambios de paquete esperan al vencimiento. La confirmación conserva actor, referencia, fechas e historial.

La pantalla de cliente no puede confirmar pagos ni activar acceso. Las cortesías conservan su flujo independiente. No se crean pagos ficticios ni se envían instrucciones bancarias inventadas si falta configurar la cuenta.

## Despliegue

Aplicar `20261114190000_manual_spei_billing.sql` y las migraciones posteriores antes de publicar el frontend. `billing-checkout` permite iniciar, actualizar y cancelar suscripciones Mercado Pago solo si `MERCADOPAGO_CHECKOUT_ENABLED=true` y los secretos están configurados. SPEI no requiere esa bandera. `billing-maintenance` y la conciliación programada siguen desactivadas mientras se valida el flujo.

No eliminar historial ni credenciales de proveedor a ciegas. `billing-webhook` valida la firma y concilia los cobros/notificaciones. Si existen autorizaciones recurrentes anteriores, revisar y cancelar esas autorizaciones en la cuenta del proveedor para detener cargos externos a CHKDOOR. El cambio de interfaz no cancela contratos ya autorizados en Mercado Pago.

Las pruebas SQL `manual-spei.sql` verifican aislamiento entre empresas, controles de roles, datos bancarios antes/después de autorización, confirmación, importe, duplicados y renovaciones. `npm run test:db` usa una base local desechable.

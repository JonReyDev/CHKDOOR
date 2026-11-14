# Suscripciones con autorización y pago manual SPEI

1. El propietario elige el cupo del plan CHKDor ($249 MXN al mes, IVA incluido, hasta 10 colaboradores; $29 MXN por cada colaborador adicional) y pulsa **Solicitar pago por SPEI** en Configuración. No hay cargos ni renovaciones automáticas. Solicitar no activa el servicio.
2. El administrador de plataforma revisa la solicitud en `/plataforma`. Configura la cuenta receptora (banco, beneficiario, CLABE e instrucciones para enviar el comprobante). Solo ese rol puede cambiar los datos bancarios.
3. Al pulsar **Autorizar y compartir datos SPEI**, la empresa puede consultar los datos de pago en Configuración. La autorización todavía no concede acceso.
4. El cliente transfiere y envía su comprobante y clave de rastreo a `jreyesdev11@gmail.com`. El administrador comprueba el abono en banco y registra importe, clave de rastreo, plan y cupo en **Registrar pago recibido**. Una captura o una solicitud comercial no acredita el pago.
5. La base verifica el rol de plataforma, solicitud autorizada, empresa, cupo, importe y referencia no duplicada. El pago activa un mes de servicio; los pagos anticipados del mismo cupo se suman al último periodo vigente. Los cambios de cupo esperan al vencimiento. La confirmación conserva actor, referencia, fechas e historial.

La pantalla de cliente no puede confirmar pagos ni activar acceso. Las cortesías conservan su flujo independiente. No se crean pagos ficticios ni se envían instrucciones bancarias inventadas si falta configurar la cuenta.

## Despliegue

Aplicar las migraciones pendientes en orden, incluyendo `20261114190000_manual_spei_billing.sql`, `20261203150000_single_chkdoor_pricing.sql`, `20261203180000_legal_acceptances.sql` y después `20261210120000_launch_readiness_alignment.sql`. La última migra el versionado legal y presupone que `legal_acceptances` ya existe. Desplegar `billing-checkout`, `billing-maintenance`, `billing-renewal-reminders` y `launch-readiness`. El checkout rechaza nuevas autorizaciones; solo permite cancelar autorizaciones recurrentes históricas. Maintenance y los avisos de renovación no operan contratos ni envían correos. El workflow de cobros no tiene programación. `BILLING_ENABLED` no activa conciliaciones.

No eliminar historial ni credenciales de proveedor a ciegas. `billing-webhook` permanece únicamente para recibir correcciones de pagos históricos con firma válida; no crea cobros nuevos. Si existen autorizaciones recurrentes anteriores, revisar y cancelar esas autorizaciones en la cuenta del proveedor para detener cargos externos a CHKDOOR. El cambio de interfaz no cancela contratos ya autorizados en Mercado Pago.

Las pruebas SQL `manual-spei.sql` verifican aislamiento entre empresas, controles de roles, datos bancarios antes/después de autorización, confirmación, importe, duplicados y renovaciones. `npm run test:db` usa una base local desechable.

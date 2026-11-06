# Estado del lanzamiento — 5 de noviembre de 2026

## Implementado y comprobado

- Suscripciones mensuales de Mercado Pago para Básico y Empresa: precio y cupos en servidor, checkout alojado, firma de notificaciones, verificación de facturas y pagos, vigencia, cancelación y conciliación. Corporativo sigue siendo una cotización asistida. No se han realizado cobros reales.
- Las 32 migraciones están aplicadas en Supabase. Se desplegaron las funciones de cobro y las correcciones de WhatsApp e incidencias. `BILLING_APP_URL` apunta al sitio de Firebase.
- Publicación de la aplicación en `https://chkdor.web.app`. Configuración → Suscripción y pagos se verificó en una sesión existente; conserva su acceso anterior.
- 97 pruebas Node, TypeScript, lint y compilación. Reproducción de las 32 migraciones desde cero y cuatro suites SQL con rollback en PostgreSQL desechable. Deno comprobó las funciones.
- El remitente desplegado es **+52 595 113 5275**, mostrado por Meta como **+52 1 595 113 5275**, nombre **Jony Reyes - Chkdor**. El token permite consultarlo y el endpoint responde correctamente al desafío del webhook.
- Se hizo una sola prueba de bienvenida al receptor indicado por el usuario. Meta aceptó la solicitud y después notificó **failed / 131049**. El webhook recibió y guardó ese fallo; no hubo entrega acreditada ni reintento automático.

## Pendientes que impiden declarar listo el lanzamiento

1. Guardar `MERCADOPAGO_ACCESS_TOKEN` y `MERCADOPAGO_WEBHOOK_SECRET` de la aplicación correcta; configurar los eventos en Mercado Pago y verificar una compra y renovación en pruebas. La conciliación programada permanece deshabilitada hasta establecer `BILLING_ENABLED=true` en GitHub Actions.
2. Revisar la categoría y contenido de las plantillas de WhatsApp en la cuenta del remitente. El número pertenece al negocio **Jony Reyes**; el usuario había seleccionado inicialmente **Chkdor**. Se pidió resolver esa selección antes de usar herramientas de plantillas en el otro negocio. El código 131049 fue reportado directamente por Meta; no se debe acreditar entrega por recibir un ID de mensaje.
3. Completar una prueba real de entrada, pausa, reanudación, salida y aviso de incidencia en una empresa de pruebas, con participación del teléfono receptor. Las pruebas locales y un webhook de estado no prueban por sí solos el recorrido completo.
4. El despliegue manual alternativo a Netlify fue rechazado con **403 Forbidden**. Firebase sí permitió publicar. Revisar permisos si se quiere mantener también `https://chkdor.netlify.app` actualizado.

## Evidencia operativa

- [Verificación de configuración y estado de entrega](https://github.com/JonReyDev/CHKDOOR/actions/runs/42164081403).
- [Prueba única de bienvenida](https://github.com/JonReyDev/CHKDOOR/actions/runs/42163979918).
- Los workflows `launch-readiness` y `whatsapp-launch-test` son manuales. El primero no envía mensajes; el segundo usa un contacto de pruebas guardado como secreto de Actions, comprueba el remitente y no modifica empleados ni checadas.

La disponibilidad de credenciales y la entrega real pendientes deben resolverse antes de abrir ventas automáticas. Las empresas anteriores conservan acceso; el primer pago verificado termina su excepción. Consulta [Cobros con Mercado Pago](COBROS-MERCADO-PAGO.md) para activar y operar la integración.

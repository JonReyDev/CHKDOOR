# Revisión para comercializar CHKDOOR — 14 de noviembre de 2026

Revisión de código local, configuración de producción, registros de WhatsApp y ejecuciones de GitHub Actions. Sin enviar mensajes, registrar pagos ni activar clientes. Es una evaluación técnica y operativa, no una certificación legal o de cumplimiento.

## Decisión

No iniciar todavía una venta general. Preparar un piloto con una empresa controlada después de resolver los bloqueos de identificación, permisos, WhatsApp y recepción SPEI. La publicación de la web y las pruebas automatizadas no acreditan un servicio completo para un cliente real.

## Ya disponible

- Frontend publicado en Firebase, con landing y acceso al panel.
- Proyectos Supabase separados para producción y pruebas.
- Solicitud inicial de suscripción conectada con la bandeja de plataforma, y administrador de pruebas asignado por indicación del usuario.
- Flujo manual SPEI: solicitud, autorización, consulta de datos bancarios y confirmación del abono por administrador de plataforma. No se activa el acceso por enviar una solicitud o autorizarla.
- Restricciones SQL de roles, cupo, importe, duplicados y renovaciones. Pruebas locales más recientes: 37 migraciones y ocho suites SQL; 111 pruebas JavaScript; TypeScript, lint y build aprobados durante la implementación.
- Checkout y conciliación automática de Mercado Pago desactivados. Se conserva historial y recepción de correcciones de pagos anteriores.

## Bloqueos antes del primer cliente de pago

### 1. Datos bancarios de producción sin configurar

`launch-readiness` devolvió `mode=manual_spei`, `bankConfigured=false`, `configurationReadable=true`, `automaticCharges=false`. Configurar banco, beneficiario, CLABE y canal para recibir comprobantes en `/plataforma`. La autorización de solicitudes exige esos datos.

Aceptar cuando una cuenta cliente autorizada vea los datos correctos, una no autorizada no los vea y un pago verificado active el periodo correcto. Esa prueba completa no se ha realizado con un cliente real.

### 2. Confirmaciones de WhatsApp sin entrega demostrada

El token permite consultar al remitente Chkdor, +1 555-334-6887; el desafío del webhook responde. Eso no prueba entrega. La última falla de respuesta de entrada consultada, del 14 de noviembre a las 07:12 de Ciudad de México, contiene el código Meta 131037. No se ha demostrado una confirmación entregada después de ese rechazo.

Resolver el bloqueo del remitente en Meta y validar, con un teléfono autorizado para pruebas: bienvenida, ENTRADA, SALIDA, ayuda, entrega de confirmaciones, conservación del movimiento si falla la respuesta e idempotencia frente a reintentos.

### 3. Identificación del teléfono puede confundir países

`src/lib/utils.ts` aún convierte cualquier teléfono de 11 dígitos que empieza por 1 a prefijo 52. Ejemplo: +1 415 234 5678 termina identificado como 524152345678. El webhook usa esa normalización antes de buscar empleado. Corregir también la normalización SQL y revisar colisiones existentes antes de modificar teléfonos almacenados.

Aceptar cuando números de distintos países no puedan coincidir por esta conversión y los formatos mexicanos válidos sigan reconociéndose.

### 4. Administración del remitente global demasiado amplia

`whatsapp-send-welcome`, acción `register`, permite que el propietario de una empresa intente registrar el remitente global. Debe estar limitado al administrador de plataforma en el servidor. El webhook tampoco comprueba `metadata.phone_number_id` antes de procesar mensajes: debe admitir únicamente el remitente configurado, o una relación explícita de remitentes admitidos.

Aceptar con pruebas negativas de propietario de empresa, usuario sin rol y eventos firmados dirigidos a otro número.

## Correcciones de producto antes de ampliar el piloto

- **Turnos nocturnos:** DashboardView filtra las jornadas por fecha de inicio antes de calcular presentes. Quien entró ayer y sigue trabajando puede no figurar después de medianoche.
- **Empleados y exportaciones:** EmployeesView consulta empleados y expedientes sin paginar. Puede omitir datos al superar el límite del API. Exportar debe incluir todo el conjunto solicitado y usar orden estable.
- **Entrega de mensajes:** los estados se sobrescriben sin ordenar por fecha del proveedor. Un evento atrasado puede cambiar leído a enviado. Conservar transiciones y fechas de forma atómica.
- **Incidencias programadas:** el workflow está activo y sus últimas ejecuciones terminaron bien, pero las cuatro consultadas estuvieron separadas por horas. El cron declara cinco minutos; no se verificó esa frecuencia efectiva. No prometer avisos puntuales hasta medir y resolver la periodicidad.
- **Código reproducible:** las modificaciones SPEI y sus migraciones están publicadas pero siguen sin commit en el repositorio local. Guardar una versión revisada para poder reconstruir, desplegar y revertir el servicio.

## Preparación comercial y de operación

Definir antes del piloto pagado:

- Paquetes, precio final, impuestos aplicables, cupos, renovaciones, suspensión, cambios de paquete y tratamiento de pagos incorrectos. Corporativo tiene cotización, pero no entra en la bandeja SPEI automatizada de Básico/Empresa; necesita un procedimiento asistido explícito.
- Un canal de soporte y recepción de comprobantes con responsable y horarios. Las solicitudes aparecen en el panel; no se han implementado avisos externos automáticos al administrador.
- Condiciones del servicio y revisar el aviso de privacidad para el servicio efectivamente ofrecido, junto con el proceso de atención de solicitudes de datos. Hay aviso publicado; no se verificó su suficiencia legal.
- Proceso de facturación/recibos, confirmación bancaria y cierre diario de pendientes. No confundir autorización de una solicitud con verificación de dinero recibido.
- Alta y capacitación del cliente: zona horaria, empleados, teléfonos, turnos, comandos y qué hacer ante una falta de confirmación.
- Monitoreo de errores, revisión de respaldos y un ensayo de restauración. No se verificó una restauración real ni la recuperación de un incidente de producción.

## Prueba de aceptación del piloto

Con dos empresas aisladas y cuentas de propietario, administrador de plataforma y trabajador:

1. Registrar empresa y comprobar que la solicitud llega al panel correcto.
2. Autorizar; verificar visibilidad de datos SPEI solamente después de la autorización.
3. Comprobar el abono y confirmar el pago una sola vez; validar periodo, cupo e historial.
4. Registrar empleado y horario; recibir bienvenida y confirmaciones reales de entrada/salida.
5. Revisar retardo, ausencia, salida pendiente, turno nocturno y reporte exportado.
6. Verificar renovación, vencimiento y acceso suspendido, conservando historial y cierre de jornadas abiertas.
7. Comprobar aislamiento entre empresas y que el cliente no pueda activar pagos ni administrar el remitente.
8. Documentar resultado, responsable de soporte y procedimiento de recuperación antes de admitir más clientes.

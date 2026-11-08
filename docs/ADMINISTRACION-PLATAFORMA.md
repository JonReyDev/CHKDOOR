# Administración de la plataforma

El propietario de CHKDOOR entra en `/plataforma` con su cuenta habitual. Las cuentas con este rol también abren el panel global al iniciar sesión en `/login`; el enlace Mi empresa vuelve al panel de cliente mediante `/login?empresa=1`. El rol es independiente de ser propietario o administrador de una empresa.

El panel permite buscar y paginar todas las empresas, consultar contactos y miembros, revisar cupos, suscripciones, pagos reales e historial administrativo. Se pueden conceder cortesías con paquete, cupo y vencimiento (hasta un año), revocarlas, suspender o restaurar servicio y confirmar solicitudes comerciales. Cada modificación requiere un motivo, una revisión explícita del cambio y una entrada en el historial.

Suspender detiene nuevas entradas y funciones del paquete; conserva los datos y permite cerrar jornadas abiertas. **Suspender no cancela la renovación en Mercado Pago**. El propietario del cliente puede cancelar su renovación desde Suscripción y pagos; el operador también puede gestionar el contrato en Mercado Pago. Conceder o revocar una cortesía no modifica pagos reales. Un pago vigente prevalece sobre la cortesía; confirmar una solicitud no acredita un cobro.

## Activación inicial

Aplicar `20261107120000_platform_admin.sql`. El workflow manual **Activar administrador inicial de plataforma** recibe el correo exacto del propietario y usa la credencial de servidor ya configurada para ejecutar `bootstrap_platform_admin`. La cuenta debe existir y tener el correo confirmado. El procedimiento es idempotente para la misma cuenta y rechaza asignar otra cuando ya existe un administrador. No crea cuentas ni contraseñas, ni confirma correos automáticamente.

El usuario solicitó expresamente **jreyesdev11@gmail.com** como administrador inicial. La migración no contiene una lista de correos privilegiados ni asigna permisos automáticamente por dominio, nombre, metadatos del registro o propiedad de una empresa.

Los datos globales solo se devuelven mediante funciones protegidas que vuelven a comprobar el rol en la base. Las tablas de roles, cortesías e historial no admiten acceso directo del cliente. La elevación inicial requiere una credencial de servidor. Los administradores de empresas continúan sujetos al aislamiento entre clientes, incluso si editan sus metadatos de cuenta.

Para cambiar o recuperar al administrador después del alta inicial se requiere una operación administrativa controlada en Supabase; no se expone un botón público de autoasignación. No se incluyen borrado de clientes, suplantación de sesiones ni modificación de precios globales.

## Verificación

`npm run test:db` reproduce las migraciones en PostgreSQL desechable y ejecuta `tests/platform-admin.sql`. Comprueba denegación a propietarios de empresas, imposibilidad de autoasignar el rol, correos no confirmados, primer administrador único, aislamiento en las consultas ordinarias, consulta global protegida, cortesías, suspensión, restauración y registro de cambios.

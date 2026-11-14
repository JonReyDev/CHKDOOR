# CHKDOOR

Aplicación de asistencia por WhatsApp con administración de empresas, empleados, horarios, incidencias y reportes. Frontend en React, TypeScript y Vite; base de datos y funciones en Supabase.

## Desarrollo local

1. Ejecuta `npm ci`.
2. Copia `.env.example` a `.env` y configura la URL y la clave publicable de Supabase.
3. Ejecuta `npm run dev`.

## Comprobaciones

```sh
npm run typecheck
npm test
npm run build
```

## Desplegar en Netlify

Importa este repositorio desde GitHub y selecciona la rama `main`. El archivo `netlify.toml` configura el comando `npm run build` y la carpeta publicada `dist`.

En las variables de entorno de Netlify, agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` con los valores de tu proyecto Supabase. Deben estar disponibles durante la compilación. Después ejecuta un nuevo deploy. No necesitas ejecutar `npm run dev` ni copiar `.env` en Netlify.

Para una carga manual, ejecuta `npm run build` localmente y sube únicamente la carpeta `dist`.

## Backend y WhatsApp

Las migraciones están en `supabase/migrations/` y las funciones en `supabase/functions/`. Las credenciales de Meta se guardan como secretos de Supabase, nunca en variables `VITE_` ni en el repositorio:

- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_VERIFY_TOKEN`
- `META_APP_SECRET`
- `WHATSAPP_GRAPH_API_VERSION`
- `WHATSAPP_WELCOME_TEMPLATE` y `WHATSAPP_WELCOME_TEMPLATE_LANGUAGE`
- `WHATSAPP_INCIDENT_TEMPLATE` y `WHATSAPP_TEMPLATE_LANGUAGE`

Meta debe aprobar el nombre visible del remitente y las plantillas. La recepción requiere verificar el webhook y suscribir los eventos `messages` en la cuenta correspondiente.

Las reglas de jornada se documentan en `docs/JORNADAS.md`. Subir el código a GitHub no copia los datos de Supabase ni despliega automáticamente la aplicación.

## Archivo y eliminación de empresas

En Configuración, el propietario puede archivar, restaurar o eliminar una empresa confirmando su nombre exacto. Las archivadas se excluyen de «Todas las empresas» y permanecen disponibles individualmente en el selector; archivar organiza la vista, no suspende la recepción de asistencia por WhatsApp. El borrado solo permite empresas sin datos operativos ni historial, y conserva las restricciones de claves foráneas.

Antes de publicar esta interfaz, aplica `supabase/migrations/20261029190000_company_lifecycle.sql`, `supabase/migrations/20261029193000_allow_empty_company_schedule_cleanup.sql` y `supabase/migrations/20261029194000_cleanup_unused_schedule_snapshots.sql`. La prueba `tests/company-lifecycle.sql` se ejecuta dentro de una transacción que se revierte, después de aplicar las migraciones, en una base de pruebas.

## Incidencias automáticas y protección de bajas

Aplica la migración `supabase/migrations/20261105120000_attendance_processing.sql` y despliega las funciones `attendance-maintenance`, `whatsapp-send-welcome` y `whatsapp-webhook`. La protección de bajas se ejecuta en la base para todas las rutas: una pausa no cierra una jornada; las simulaciones y los movimientos anulados no cuentan como movimientos efectivos.

La pantalla de Incidencias consulta el historial con paginación. La detección se ejecuta en `attendance-maintenance`, sin depender de un navegador abierto. Supabase Cron la invoca cada cinco minutos con `pg_net` y credenciales en Vault. El workflow `.github/workflows/attendance-maintenance.yml` queda como recuperación manual. Consulta [Programación de incidencias](docs/PROGRAMADOR-INCIDENCIAS.md). Configura en los secretos de GitHub Actions:

- `SUPABASE_URL`: URL del proyecto.
- `SUPABASE_SECRET_KEY`: clave de servidor `sb_secret_…`, reconocida por `@supabase/server` en `SUPABASE_SECRET_KEYS`. Nunca uses una variable `VITE_` para ella.

Las variables y plantillas de WhatsApp siguen configurándose en Supabase. El workflow solo llama a una función ya desplegada; no aplica migraciones ni despliega código. La frecuencia efectiva se consulta con `attendance_scheduler_health()`; revisa los estados HTTP además de que el trabajo Cron esté activo. Ningún programador garantiza puntualidad durante una interrupción de infraestructura.

La detección reconcilia los últimos 14 días y resuelve también los retardos automáticos que dejaron de corresponder tras una corrección. Conserva las decisiones manuales. Los avisos nuevos se encolan solo si la hora programada está dentro de las últimas 24 horas; las reparaciones históricas no envían una ráfaga de mensajes antiguos. Cada aviso se reclama una sola vez antes de contactar a Meta. Si hay un timeout o un resultado ambiguo, no se reenvía automáticamente: revisa la entrega y usa el reintento manual de la incidencia cuando corresponda. Los trabajos `sending` sin finalizar requieren esa misma revisión. El proceso mantiene la recepción de empresas archivadas, conforme al comportamiento documentado arriba.

Las migraciones históricas duplicadas conservan su identificador como archivos sin operaciones; las definiciones canónicas anteriores se ejecutan en una instalación limpia. La migración nueva elimina además cualquier política `anon_*` residual de las tablas antiguas. No borres versiones del historial de una base existente para aplicar estos cambios.

## Recuperación de contraseña

El formulario de acceso incluye «Olvidé mi contraseña» y la ruta `/reset-password` permite establecer la nueva contraseña desde el enlace enviado por Supabase. Agrega `https://TU-DOMINIO/reset-password` a las URLs de redirección permitidas en Supabase Auth, y la URL local equivalente durante desarrollo. El formulario informa si el enlace no es válido o caducó.

## Pruebas de base de datos

`npm run test:db` crea un clúster PostgreSQL local desechable, reproduce todas las migraciones y ejecuta las pruebas SQL de integridad, ciclo de vida de empresas y procesamiento de incidencias. Nunca lee `.env` ni se conecta a una base existente. Requiere `initdb`, `pg_ctl`, `psql` y la extensión `pgcrypto`; si no están en PATH, define `POSTGRES_BIN` con la carpeta `bin` de PostgreSQL. El bootstrap simula los roles y la identidad de Supabase; la pasarela Auth y Meta se validan por separado en el entorno desplegado.

El lint de la raíz se limita al proyecto CHKDOOR: excluye los proyectos independientes `Fotonary/`, `repara-ya/` y los artefactos `output/`. Cada aplicación anidada conserva sus propias comprobaciones.

## Suscripciones y verificación del lanzamiento

Consulta [Cobros manuales por SPEI](docs/COBROS-MANUALES-SPEI.md) para solicitudes de suscripción, autorización, datos bancarios y confirmación manual del pago. `launch-readiness` comprueba la configuración sin enviar mensajes ni cobrar. Mercado Pago queda desactivado para nuevas contrataciones.

## Administrador de plataforma

El panel global está en `/plataforma`. El rol se asigna únicamente desde servidor a una cuenta confirmada; ser propietario de una empresa no concede ese acceso. Consulta [Administración de plataforma](docs/ADMINISTRACION-PLATAFORMA.md).

## Vacaciones solicitadas por WhatsApp

El trabajador puede iniciar una solicitud con `VACACIONES` y responder las fechas. El administrador revisa el periodo completo en Incidencias; una solicitud pendiente no justifica faltas. Consulta [Vacaciones por WhatsApp](docs/VACACIONES-WHATSAPP.md) para uso, permisos y despliegue.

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

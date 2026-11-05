# Revisión de código — 5 de noviembre de 2026

**Actualización tras las correcciones:** se corrigieron las migraciones duplicadas, la protección de bajas en la base, la consulta y reconciliación de incidencias, el acceso a Horas extras, los registros irregulares, la oferta de los planes y las rutas de Netlify. Se añadió recuperación de contraseña y un proceso automático de servidor con cola de avisos. La carga de las vistas administrativas es diferida para reducir el paquete inicial. Fotonary ya instala sus dependencias y pasa tipos, pruebas y exportación web.

Validación: 63 pruebas de Node; TypeScript y lint de CHKDOOR; compilación de producción; comprobación Deno de las tres funciones; reproducción de las 31 migraciones y tres suites SQL en PostgreSQL local desechable; navegación comprobada en Chrome con datos ficticios y recuperación de acceso sin enviar correos. Consulta README para el despliegue: la nueva migración, las funciones, los secretos del programador y la URL de recuperación de Supabase Auth deben configurarse en el entorno publicado. Los hallazgos siguientes documentan el estado original, anterior a estas correcciones.

Revisión local de CHKDOOR, sus migraciones y funciones, y comprobaciones de los proyectos anidados Fotonary y repara-ya. No se modificó el código funcional ni se ejecutaron migraciones o envíos de WhatsApp. Los hallazgos de ejecución remota requieren validación en una base de pruebas; las pruebas locales usan simulaciones y no acreditan el funcionamiento del servicio desplegado.

## Comprobaciones ejecutadas

| Proyecto | Tipos | Pruebas | Compilación |
| --- | --- | --- | --- |
| CHKDOOR | Correctos | 51/51 | Correcta; aviso por JS de 667.81 kB sin comprimir |
| Fotonary | Falla: faltan dependencias Expo en el entorno local | 6/6 | No ejecutada |
| repara-ya | Correctos | 5/5 | No ejecutada |

`npm run lint` desde la raíz falla: 44 errores y 13 advertencias. Incluye proyectos anidados, referencias y archivos de `output/`. En `src/` de CHKDOOR aparece un error `prefer-const` en AnimatedMetric y advertencias de efectos en ClockMark y StartupExperience. Los errores del código archivado de repara-ya no implican que formen parte de su aplicación actual: su tsconfig los excluye.

## Hallazgos prioritarios

### 1. Alta: la secuencia de migraciones no se puede reproducir limpiamente

`supabase/migrations/20261018052455_multi_company_work_schedules.sql:133` crea `organizations_select_member`. `20261018065829_20261018052455_multi_company_work_schedules.sql:133` vuelve a crearla sin eliminarla primero. PostgreSQL rechaza esa segunda creación. Antes de ese punto, la copia `20261018065825_20260928035255_create_time_clock_schema.sql` vuelve a introducir políticas anónimas que la migración multiempresa había eliminado.

Impacto: una instalación desde cero o una reconstrucción puede detenerse; si se aplican archivos por separado y queda un estado parcial, hay que comprobar las políticas permisivas reintroducidas. No se verificó que la base desplegada tenga ese estado. Resolver el historial con conocimiento de las migraciones ya aplicadas, y verificarlo en una base desechable antes de publicar cambios.

### 2. Alta: incidencias se calculan con consultas sin paginación

`src/views/IncidentsView.tsx:102–112` consulta empleados, movimientos e incidencias sin usar `allRows`, aunque sí lo usa para versiones y asignaciones. La consulta final de incidencias tampoco pagina.

Impacto: cuando los resultados superan el límite del API, se omiten checadas. Con un límite de 1,000, 40 empleados con dos movimientos diarios durante 14 días producen 1,120 movimientos. El código puede generar y notificar faltas o salidas omitidas usando un conjunto incompleto. Paginar todas las fuentes antes de generar o resolver incidencias.

### 3. Alta: es posible dar de baja con una jornada abierta

`src/views/EmployeeForm.tsx:275–285` consulta el último movimiento en `clock_entries` y solo bloquea cuando es `in`. Si el último movimiento es `break_start` o `break_end`, la jornada sigue abierta y la baja se permite. La tabla consultada incluye movimientos anulados, sustituidos y simulados. Además, desactivar el interruptor Activo al editar guarda directamente `active: false` en `handleSubmit`, sin pasar por esta validación.

Impacto: una persona puede quedar inactiva antes de registrar la salida y el webhook ignora los mensajes de empleados inactivos. Validar el estado efectivo de la jornada desde el servidor para todas las rutas de desactivación.

### 4. Alta: la generación y notificación automática de incidencias depende de abrir la pantalla

`src/views/IncidentsView.tsx:210–246` crea incidencias y envía avisos durante `refresh`, ejecutado al montar la vista y cada minuto mientras está abierta. No se encontró una tarea programada equivalente en el backend del repositorio.

Impacto: sin esa pantalla abierta no se ejecuta este proceso; al abrirla puede generar avisos retrospectivos de los últimos 14 días. Trasladar la detección a un proceso programado, con control de duplicados y política explícita de notificaciones históricas. No se verificó si existe una programación externa al repositorio.

### 5. Media: corregir una entrada no elimina un retardo automático obsoleto

`src/views/IncidentsView.tsx:189–191` identifica incidencias abiertas que ya no corresponden, pero excluye expresamente `late_arrival` de su resolución. Si se corrige una entrada tardía a una hora puntual, el retardo puede seguir abierto aunque el cálculo de jornadas ya no lo considere tardío.

Reconciliar los retardos contra los movimientos efectivos y conservar el motivo del ajuste en el historial.

### 6. Media: la revisión de horas extra no tiene acceso desde el menú

`src/App.tsx:26–36` no contiene ningún elemento que seleccione `overtime`; `companyView` sí implementa ese caso con `ReportsView overtimeOnly`. La pantalla normal de Reportes muestra totales, pero los botones Aprobar, Rechazar y Reabrir están en la rama `overtimeOnly`.

Impacto: la funcionalidad de autorización existe, pero no es accesible mediante la navegación actual. Añadir un acceso verificable.

### 7. Media: dos opciones del menú no ofrecen la función diferenciada que anuncian

`src/App.tsx:30–35`: Programación de turnos usa el mismo identificador que Horarios, y Registros irregulares usa el mismo que Registros. `activeSection` cambia el resaltado, pero no se pasa como filtro a las vistas.

Impacto: Registros irregulares muestra todos los registros, sin un filtro específico. Programación de turnos muestra exactamente la pantalla de Horarios. Implementar las diferencias o consolidar los accesos.

### 8. Media: el plan Empresa anuncia funcionalidades que la interfaz no entrega

`src/lib/plans.ts` anuncia reporte ISR y exportaciones Excel/PDF. `src/views/ReportsView.tsx` implementa CSV y declara expresamente que no calcula ISR ni nómina fiscal. No se encontró una exportación equivalente a Excel o PDF para los reportes.

Impacto: la oferta comercial promete capacidades que el producto revisado no ofrece. Ajustar la oferta o implementar y verificar esas funciones.

## Otros puntos

- `src/views/AuthView.tsx` permite registro e inicio de sesión, pero no ofrece recuperación de contraseña ni un flujo para establecer una nueva. Un usuario que la olvide no puede recuperarla desde esta interfaz.
- `public/_redirects` envía las rutas de aplicación de Netlify a `index.html`, mientras `scripts/prerender.mjs` genera `app.html` específicamente como shell sin indexación. Firebase sí utiliza `app.html`. Alinear las rutas de ambos despliegues para servir los metadatos previstos.
- Fotonary no se puede verificar con TypeScript en el estado local actual: falta `expo/tsconfig.base` y módulos como `expo-router` y `react-native`. Sus seis pruebas solo cubren el reductor, no las pantallas. Instalar sus dependencias propias antes de atribuir todos esos diagnósticos al código.
- Los scripts de prueba SQL `tests/journey-integrity.sql`, `tests/company-lifecycle.sql` y `repara-ya/tests/directory-rls.sql` no se ejecutan con `npm test`. Queda pendiente correrlos en una base de pruebas con las migraciones aplicadas.

## Alcance y límites

Se revisaron estructura, navegación, consultas, flujos de empleados, reportes e incidencias, autenticación, funciones de WhatsApp, migraciones y configuración de publicación. No se probaron sesiones reales con distintos roles, la entrega real en Meta, ni el estado efectivo de políticas y migraciones del Supabase remoto. Pasar compilación y pruebas unitarias no descarta los fallos descritos. La revisión es un diagnóstico local, no una certificación exhaustiva de cada interacción ni una auditoría del entorno de producción.

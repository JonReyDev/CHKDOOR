# Revisión de CHKDOOR — 11 de noviembre de 2026

Revisión del código local de acceso y recuperación, alta de empresas, empleados e importación, horarios, registros y correcciones, jornadas, incidencias y vacaciones, reportes, administración de plataforma, cobros, WhatsApp, migraciones y publicación. No se modificó código funcional, no se borraron datos, no se aplicaron migraciones remotas ni se enviaron mensajes o solicitudes reales de registro a Meta.

## Resultado

Las comprobaciones existentes pasan, pero hay seis hallazgos que requieren corrección. Los dos primeros afectan la identificación del remitente o el alcance de permisos sobre la conexión compartida. Pasar las pruebas no certifica el servicio publicado.

| Comprobación local | Resultado |
| --- | --- |
| `npm test` | 115 pruebas aprobadas, sin omisiones |
| `npm run typecheck` | Aprobada |
| `npm run lint` | Aprobada |
| `npm run build` | Aprobada, portada prerenderizada y shell de aplicación generados |
| `npm run test:db` | 35 migraciones reproducidas desde cero; siete suites SQL aprobadas en PostgreSQL desechable |

Las suites SQL fueron journey-integrity, company-lifecycle, attendance-processing, billing, platform-admin, company-phone y vacation-requests. Sus transacciones se revirtieron. Se hicieron reproducciones adicionales en memoria reutilizando los simuladores de las pruebas existentes; sus peticiones a Meta y su almacenamiento fueron ficticios.

## 1. Alta: un teléfono internacional puede identificarse como otro mexicano

**Referencia:** `src/lib/utils.ts:6`; consumidores en el formulario, importación y webhook.

`normalizePhoneNumber` convierte cualquier secuencia de once dígitos que empieza por `1` a un número con prefijo `52`. Ejemplo ejecutado: `+1 415 234 5678` se convierte en `524152345678` y `isValidMexicanPhone` devuelve `true`. El formulario ofrece Estados Unidos, aunque la validación pretende admitir solo México.

El webhook aplica esa misma transformación al remitente antes de buscar al empleado. Si existe el empleado mexicano con los diez dígitos coincidentes, un mensaje del teléfono internacional puede atribuirse a ese perfil. Además, una bienvenida puede dirigirse al número mexicano transformado. No se probó este envío con personas reales.

**Corrección:** preservar el código internacional explícito y rechazar países no admitidos; eliminar la equivalencia entre `1` y `52` de la identificación de remitentes. Revisar también `normalize_employee_phone` en la migración de teléfonos por empresa y los datos existentes antes de cambiar claves normalizadas. Añadir casos de colisión entre países.

## 2. Alta: propietarios de empresas pueden invocar el registro del remitente global

**Referencia:** `supabase/functions/whatsapp-send-welcome/index.ts:40`; formulario en `src/views/WhatsAppSetupView.tsx:130`.

La acción `register` verifica que el usuario sea propietario de la empresa enviada, pero usa `WHATSAPP_PHONE_NUMBER_ID` y el token global de Supabase. No comprueba el rol de administrador de plataforma ni una relación entre esa empresa y el número. El alta pública de empresas permite obtener el rol propietario de una empresa propia.

Reproducción local con propietario de empresa: la función alcanzó una petición simulada a `/configured-number/register` y respondió 200 cuando el simulador devolvió éxito. Esto demuestra el permiso excesivo del endpoint; no demuestra que Meta acepte un registro o cambie la protección de un número real en cualquier estado.

**Corrección:** reservar la administración del remitente compartido al administrador de plataforma, verificándolo en el servidor. Si se pretende un remitente por cliente, almacenar y validar esa relación explícitamente. Ocultar el formulario en la interfaz no basta.

## 3. Media: el webhook procesa eventos de otros números de la misma app

**Referencia:** `supabase/functions/whatsapp-webhook/index.ts:134`.

Se verifica la firma de la app, pero no `value.metadata.phone_number_id` antes de extraer mensajes. Las respuestas salen siempre por el número configurado globalmente. Una firma válida acredita la app, no que el mensaje se haya dirigido al remitente que esta instalación atiende.

Reproducción: un evento firmado con `metadata.phone_number_id = different-sender` guardó una entrada y generó una respuesta simulada desde `test-phone`. El impacto requiere que la app reciba eventos de más de un número, por ejemplo al mantener pruebas y producción en la misma integración.

**Corrección:** validar el destinatario contra el número configurado antes de procesar cada cambio, o resolverlo mediante un mapa explícito de números admitidos. Probar eventos ajenos y múltiples cambios en un mismo payload.

## 4. Media: el estado de entrega puede retroceder

**Referencia:** `supabase/functions/whatsapp-webhook/index.ts:140` y `supabase/migrations/20261025230600_track_whatsapp_delivery_status.sql`.

Cada evento sobrescribe `status` mediante un upsert incondicional y usa la hora del servidor, ignorando la fecha del evento del proveedor. No hay un trigger que ordene las transiciones.

Reproducción: procesar primero `read` y después un `sent` más antiguo produjo escrituras `read → sent` para el mismo mensaje. Así, la interfaz puede perder la evidencia de lectura y mostrar un estado anterior.

**Corrección:** conservar eventos o aplicar una actualización atómica con reglas de transición y fechas del proveedor. Incluir pruebas de eventos retrasados, duplicados y carreras entre aceptación y entrega.

## 5. Media: empleados y exportaciones pueden quedar incompletos por el límite del API

**Referencia:** `src/views/EmployeesView.tsx:97`.

`loadEmployees` consulta empleados y expedientes sin paginar. La pantalla, búsqueda y exportaciones CSV/XLSX usan ese arreglo. Si hay más registros que el límite configurado en Supabase, faltarán empleados y departamentos sin advertencia; el orden por nombre tampoco tiene un desempate por ID.

El límite real de la instalación remota no se consultó. El problema aparece al superarlo; no significa que la lista actual ya esté truncada.

**Corrección:** paginar ambas consultas con orden estable y `allRows`, o implementar paginación de servidor con búsqueda y exportación completas. Probar un conjunto mayor al límite del API.

## 6. Media: los presentes desaparecen al cruzar medianoche

**Referencia:** `src/views/DashboardView.tsx:53`.

El resumen filtra jornadas por su fecha de inicio antes de obtener el conjunto de presentes. Un empleado que entró ayer a las 22:00 y sigue trabajando hoy a la 01:00 queda fuera de ese conjunto, aunque su jornada siga abierta.

Reproducción local: una entrada `2026-11-11T04:00:00Z` corresponde al 10 de noviembre a las 22:00 en Ciudad de México. El cálculo conserva la jornada abierta con fecha `2026-11-10`, pero el filtro del resumen para el día 11 devuelve cero filas.

**Corrección:** calcular presencia actual a partir de las jornadas abiertas, incluidas las iniciadas el día anterior, y separar ese indicador de los movimientos cuya fecha de inicio es hoy. Probar turnos nocturnos antes y después de medianoche.

## WhatsApp y el nombre visible

La consulta `diagnose` solo solicita `id,display_phone_number,verified_name`; su propio mensaje advierte que no confirma registro ni aprobación de plantillas. No permite diagnosticar por sí sola el rechazo del nombre visible que el usuario reportó. Las instrucciones de instalación de la interfaz tampoco sustituyen la revisión de Meta.

El aviso compartido por el usuario, «This name is not related to your registered business name», se refiere a la relación del nombre visible con el negocio. Borrar empresas o empleados en Supabase no corrige esa revisión. El número real configurado en los secretos del proyecto desplegado no quedó confirmado en esta revisión.

## Límites y siguientes pasos

No se pudo completar la navegación visual: la conexión con Chrome falló al intentar acceder a la pestaña publicada. No se verificaron sesiones reales de distintos roles, pantallas móviles, migraciones y políticas efectivamente desplegadas, credenciales remotas, entrega de WhatsApp, suscripción de eventos, programación activa ni cobros reales de Mercado Pago. Las funciones se probaron con simuladores que omiten la capa real de autenticación de `@supabase/server`; no se ejecutó una comprobación Deno porque no está instalado en este entorno.

Prioridad recomendada: corregir identificación de teléfonos y autorización del registro global; después validar destino y estados de webhook, paginación y presencia nocturna. Tras esos cambios, repetir las comprobaciones pertinentes y validar el recorrido completo en un entorno de pruebas con una cuenta y teléfono controlados. El diagnóstico no autoriza borrar datos ni cambiar la configuración de Meta.

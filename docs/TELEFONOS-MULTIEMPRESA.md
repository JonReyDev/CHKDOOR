# Un teléfono en varias empresas

La migración `20261107140000_employee_phone_per_company.sql` sustituye la unicidad global del teléfono por una restricción por empresa. Se consideran equivalentes los formatos locales de México, +52 y el formato antiguo +52 1. Dentro de una misma empresa no se permite duplicar un empleado, aunque esté inactivo; se debe revisar o reactivar su perfil existente. Sus perfiles e historiales en distintas empresas permanecen independientes.

Cada empresa recibe un código de ocho caracteres, visible en Empleados y en Configuración → Conexión con WhatsApp. El código identifica la empresa y no se puede cambiar desde el cliente. No es una contraseña: conocerlo no permite checar con un teléfono ajeno.

Si una persona está activa en una sola empresa, los comandos habituales siguen funcionando: `ENTRADA`, `SALIDA`, `PAUSA`, `PAUSA LIBRE` y `REANUDAR`. Si está activa en varias, debe indicar la empresa en **cada movimiento**, por ejemplo `ENTRADA #A1B2C3D4` y `SALIDA #A1B2C3D4`. El código del ejemplo es ilustrativo; debe usar el que aparezca en su empresa.

Sin código, WhatsApp devuelve instrucciones con las empresas vinculadas a ese teléfono y no registra la checada. Un código inválido o que no corresponde al teléfono tampoco genera movimientos. Las confirmaciones incluyen el nombre de la empresa. No se infiere la empresa por horario, último movimiento ni orden de consulta.

Los mensajes que ya recibieron instrucciones no se convierten posteriormente en checadas si cambian las relaciones activas. Se conserva la identificación única del evento de Meta y la deduplicación de movimientos. La consulta que resuelve las empresas de un teléfono solo admite llamadas del servidor; los administradores de clientes siguen sujetos al aislamiento de datos.

La migración no borra ni reasigna empleados, ni altera sus teléfonos originales. La clave normalizada se calcula en una columna generada. Si una instalación histórica contiene teléfonos equivalentes repetidos dentro de una misma empresa, la creación del índice se detiene para resolver esos perfiles con revisión; no los combina automáticamente.

Verificación: `tests/company-phone.sql` comprueba normalización, duplicados por empresa, permisos y resolución inequívoca. `tests/webhook-companies.test.mjs` verifica los mensajes sin código, los códigos explícitos, pausas, reintentos y fallos transitorios sin crear datos en producción.

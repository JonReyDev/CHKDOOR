# Memorándum ejecutivo de venta — CHKDor

**Borrador no confidencial · 10 de diciembre de 2026**
**Uso:** resumen inicial para explorar interés; no es una oferta, valoración ni garantía de resultados.

## Resumen

CHKDOR es una aplicación web para administrar asistencia de equipos. El personal puede registrar entradas, salidas y pausas por WhatsApp; los administradores gestionan empleados y horarios y consultan jornadas, incidencias y reportes en el panel. El producto aborda la fragmentación de checadas y seguimiento de asistencia, especialmente cuando una organización necesita un flujo sencillo para sus colaboradores y una vista común para administración.

La aplicación cuenta con planes publicados por colaborador: **Básico, $29 MXN al mes**, y **Empresa, $45 MXN al mes**; Corporativo se cotiza a medida. La contratación nueva se tramita por solicitud y pago manual SPEI: la empresa no se activa al solicitar ni al compartir un comprobante; un administrador verifica el abono y registra el pago. No hay cobro automático para nuevas suscripciones.

## Métricas financieras — no verificadas / no calculables

El propietario indicó que no tiene disponibles cifras de clientes/puestos pagados, ingresos de los últimos 12 meses, gastos, compensación del dueño ni pasivos. Por eso:

| Métrica | Resultado |
|---|---|
| MRR actual | No disponible; no se puede verificar con la información recibida. |
| ARR real | No calculable. ARR debe derivarse de suscripciones activas y pagadas recurrentes, no del precio publicado, cuentas registradas, cortesías ni solicitudes pendientes. |
| Ingreso de los últimos 12 meses | No disponible. |
| Margen neto | No calculable sin ingresos y gastos reales del mismo periodo. |
| SDE | No calculable sin estado de resultados y ajustes respaldados. No se asigna valor de cero. |
| Valor de venta | No estimado: faltan métricas financieras, retención y evidencia de demanda. |

Fórmulas para completar con evidencia contable:

- **MRR:** suma del ingreso mensual recurrente neto de suscripciones pagadas vigentes.
- **ARR:** MRR × 12, siempre que la recurrencia y vigencia de los contratos estén verificadas.
- **Margen neto:** utilidad neta ÷ ingresos del periodo.
- **SDE orientativo:** utilidad antes de impuestos + intereses + depreciación/amortización + compensación y beneficios del propietario + gastos extraordinarios/discrecionales demostrables. Restar el coste razonable de reemplazar funciones esenciales del propietario cuando aplique. Un contador o asesor de transacciones debe validar los ajustes.

## Operación y preparación de venta

El software contempla aislamiento entre empresas, gestión de empleados y horarios, auditoría de correcciones, consentimiento/baja de WhatsApp, incidencias y reportes. La documentación describe administración de pagos SPEI y el panel global de empresas, suscripciones, cortesías y pagos. Las pruebas automatizadas y el build verifican el código, pero no prueban adopción, ingresos, entrega en Meta ni resultados operativos de clientes reales.

El proceso de soporte disponible en el producto dirige a los trabajadores al administrador de su empresa, que puede escalar el caso a CHKDor. No se identificó un canal central de soporte, responsable, horario, sistema de tickets ni SLA documentado. El cobro manual también implica conciliación y activación dependientes de una persona. Ver `docs/PROCESO-SOPORTE-CHKDOR.md` para el flujo conocido y las brechas.

## Oportunidades no explotadas (hipótesis, no resultados)

- Medir un piloto pagado de principio a fin y convertirlo en evidencia de activación, uso, retención, renovaciones y coste de adquisición.
- Reducir fricción de alta y cobro: formalizar el soporte, recordatorios de renovación y conciliación; evaluar automatización de pagos solo cuando exista un flujo de cumplimiento y reconciliación fiable.
- Probar adquisición por contadores, consultores de nómina y proveedores de RR. HH. con un segmento concreto y medir conversión antes de ampliar marketing.
- Validar el plan Corporativo con clientes reales. La lista comercial menciona múltiples sedes e integración de nómina, pero el repositorio advierte que no hay catálogos independientes de sucursales/departamentos; no presentar esas capacidades como entregadas sin verificación.
- Instrumentar métricas de producto y soporte por cohorte para determinar qué segmento retiene y qué funcionalidades convierten a Empresa.

## Información necesaria para una versión financiera

Exportar un resumen agregado de suscripciones pagadas activas y puestos facturados; ingresos cobrados por mes y plan durante los últimos 12 meses; gastos por categoría; conciliaciones/reembolsos; salario, beneficios y gastos discrecionales del propietario; horas y funciones del propietario; deuda, impuestos por pagar y obligaciones con clientes. No incluir nombres de trabajadores, teléfonos, CLABE, tokens ni credenciales en el teaser.

**Conclusión:** CHKDor puede presentarse como un producto de software con precios y funciones definidos, pero hoy no hay base para describir ingresos, margen, SDE, ARR ni valoración como reales. Antes de una venta formal, reconstruir y respaldar las métricas con contabilidad y registros de pago; confirmar además clientes activos, contratos, derechos de propiedad intelectual, privacidad y estado de producción.

## Fuentes internas

- `src/lib/plans.ts`
- `docs/COBROS-MANUALES-SPEI.md`
- `docs/ADMINISTRACION-PLATAFORMA.md`
- `docs/REGISTRO-EMPRESAS.md`
- `docs/LISTO-PARA-VENTA-2026-11-14.md`
- `docs/PROCESO-SOPORTE-CHKDOR.md`

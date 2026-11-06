# Registro de empresas

El flujo de cobro y las restricciones actuales se describen en [Cobros con Mercado Pago](COBROS-MERCADO-PAGO.md). El contenido siguiente documenta el seguimiento comercial manual anterior; confirmar una solicitud nunca acredita un pago.

Aplicar `supabase/migrations/20261028120000_company_registration.sql` antes de publicar el frontend. No requiere cambios en las empresas existentes: las solicitudes solo se crean para nuevas altas desde el asistente.

Las tarjetas de precios llevan al registro conservando el paquete. El paquete también se guarda en los metadatos de la cuenta para recuperarlo tras confirmar el correo. El asistente solicita cantidad de colaboradores, nombre comercial, correo de contacto, teléfono, RFC opcional y zona horaria. Los importes son estimados mensuales con los precios ya publicados; Corporativo requiere cotización.

`register_organization` crea empresa, membresía de propietario y solicitud en una sola transacción. La solicitud comienza en `pending`. Los administradores de la empresa pueden consultarla, pero no modificar su estado. El registro por sí solo no procesa pagos ni envía correos comerciales. Tras aplicar la migración de billing, la contratación se realiza desde Suscripción y pagos y el acceso depende del periodo verificado. Mientras se confirma, el cliente puede preparar su operación con las pantallas existentes de empleados y horarios. Este cambio no incorpora catálogos independientes de sucursales o departamentos ni sustituye el acceso actual del trabajador.

## Operación manual

Usar el editor SQL de Supabase con acceso administrativo para revisar solicitudes:

```sql
select r.*, o.name
from public.organization_registrations r
join public.organizations o on o.id = r.organization_id
where r.status = 'pending'
order by r.created_at;
```

Después de verificar la contratación por el proceso comercial acordado, confirmar exclusivamente la empresa correspondiente:

```sql
update public.organization_registrations
set status = 'confirmed'
where organization_id = 'UUID-DE-LA-EMPRESA' and status = 'pending';
```

Para cancelar, usar `cancelled`. El estado se ve en Configuración al volver a cargar la página. La confirmación registra el seguimiento comercial; no representa una validación automática de pago ni controla el acceso al panel.

# Mercado Pago

CHKDOOR ofrece suscripciones mensuales por colaborador. La integración usa el producto **Suscripciones** de Mercado Pago, con un importe mensual fijo para el plan y cupo elegidos al contratar. La renovación es automática hasta que el propietario la cancele; cancelar detiene renovaciones futuras, pero conserva el periodo que ya se pagó. Los cambios de plan o cupo se realizan al terminar ese periodo.

El checkout se mantiene desactivado por defecto. Para cobros reales, configura en Supabase Functions los secretos del servidor con credenciales productivas de la aplicación **CHKdor**:

- `MERCADOPAGO_ACCESS_TOKEN`
- `MERCADOPAGO_WEBHOOK_SECRET`
- `MERCADOPAGO_CREDENTIALS_MODE=production`
- `BILLING_APP_URL=https://chkdor.web.app`
- `MERCADOPAGO_CHECKOUT_ENABLED=false` hasta completar la revisión y confirmar que las credenciales son las productivas correctas.

No uses prefijos `VITE_`, no guardes tokens en el frontend y no los compartas en chat. El propietario escribe en el checkout el correo asociado a su cuenta activa de Mercado Pago; no se reutiliza automáticamente el correo de acceso a CHKDor. Configura en Mercado Pago los eventos `payment`, `subscription_preapproval` y `subscription_authorized_payment`; la firma del webhook se valida antes de consultar o cambiar datos.

Antes de volver a habilitar el checkout, verifica autorización, cobro recurrente, cancelación, renovación y revocación por reembolso/contracargo. Las credenciales productivas solo se habilitan después de esa revisión.

Los pagos SPEI manuales siguen disponibles como alternativa y no se mezclan con una solicitud SPEI pendiente o una suscripción de Mercado Pago activa. Consulta [Cobros manuales SPEI](COBROS-MANUALES-SPEI.md).

La aplicación **CHKdor** ya existe en el Developer Dashboard (ID `2932442860144837`, producto Suscripciones); no hace falta crear otra. Las funciones de checkout y conciliación no se despliegan ni se habilitan automáticamente por configurar el MCP.

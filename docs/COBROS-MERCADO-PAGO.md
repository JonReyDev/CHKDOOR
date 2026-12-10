# Mercado Pago

CHKDOOR ofrece suscripciones mensuales por colaborador. La integración usa el producto **Suscripciones** de Mercado Pago, con un importe mensual fijo para el plan y cupo elegidos al contratar. La renovación es automática hasta que el propietario la cancele; cancelar detiene renovaciones futuras, pero conserva el periodo que ya se pagó. Los cambios de plan o cupo se realizan al terminar ese periodo.

El checkout se mantiene desactivado por defecto. Para habilitar pruebas, configura en Supabase Functions los secretos del servidor usando credenciales de prueba de la aplicación **CHKdor**:

- `MERCADOPAGO_ACCESS_TOKEN`
- `MERCADOPAGO_WEBHOOK_SECRET`
- `BILLING_APP_URL=https://chkdor.web.app`
- `MERCADOPAGO_CHECKOUT_ENABLED=true`

No uses prefijos `VITE_`, no guardes tokens en el frontend y no los compartas en chat. Conserva `MERCADOPAGO_CHECKOUT_ENABLED=false` hasta confirmar que las credenciales corresponden a pruebas y que el webhook apunta a la función `billing-webhook`. Configura en Mercado Pago los eventos `payment`, `subscription_preapproval` y `subscription_authorized_payment`; la firma del webhook se valida antes de consultar o cambiar datos.

El flujo de prueba debe verificar autorización, cobro recurrente, cancelación, renovación y revocación por reembolso/contracargo. No habilites credenciales productivas ni despliegues pagos reales hasta completar esas pruebas y aprobarlo expresamente.

Los pagos SPEI manuales siguen disponibles como alternativa y no se mezclan con una solicitud SPEI pendiente o una suscripción de Mercado Pago activa. Consulta [Cobros manuales SPEI](COBROS-MANUALES-SPEI.md).

La aplicación **CHKdor** ya existe en el Developer Dashboard (ID `2932442860144837`, producto Suscripciones); no hace falta crear otra. Las funciones de checkout y conciliación no se despliegan ni se habilitan automáticamente por configurar el MCP.

# Datos fiscales del proveedor y operación de CFDI

Uso interno para preparar la operación de CHKDor. No publicar ni emitir comprobantes con el régimen fiscal indicado aquí hasta cotejarlo con la Constancia de Situación Fiscal vigente y confirmarlo con contador/a.

## Datos entregados por el titular

- Nombre fiscal proporcionado: **JONY REYES PÉREZ**.
- RFC proporcionado: **REPJ880411HS1**.
- Domicilio proporcionado: **Av. Acuitlapilco, Mz. 1, Lt. 7, Col. Unión Antorchista, Chimalhuacán, Estado de México, C.P. 56335**.
- Régimen: el titular indicó que está **por cambiar a actividad empresarial**. El régimen actual y la fecha efectiva del cambio quedan **pendientes de verificar en SAT**. No asumir una clave de régimen ni que el cambio ya surtió efecto.
- Código postal fiscal: confirmar en la Constancia de Situación Fiscal que el domicilio y el CP 56335 coinciden con los datos fiscales. El CP de contacto no debe identificarse como fiscal hasta cotejarlo.
- Correo operativo para facturación y soporte: **jreyesdev11@gmail.com** (confirmar que se usará para recibir solicitudes y entregar archivos).

## Antes de cobrar a clientes

1. Confirmar nombre, RFC, régimen vigente, obligaciones, domicilio y CP fiscal en la constancia actual del SAT. Actualizar la actividad/régimen primero si así lo indica la asesoría contable.
2. Confirmar con contador/a tratamiento de IVA, momento de acumulación, CFDI para cada pago mensual SPEI de CHKDor, correcciones o devoluciones y, si corresponde, factura global. Revisar por separado cualquier cargo o cancelación de autorizaciones históricas de Mercado Pago. No configurar una clave de producto/servicio, objeto de impuesto ni método/forma de pago sin esa revisión.
3. Habilitar emisión y timbrado de CFDI 4.0 mediante el servicio gratuito del SAT o un PAC autorizado. Verificar e.firma/CSD vigentes según el método y custodiar claves fuera del repositorio y de la aplicación cliente.
4. Definir una rutina diaria de conciliación banco/SPEI ↔ CFDI: verificar abonos, identificar la empresa y el periodo, registrar clave de rastreo, datos del receptor, UUID, importe e impuestos; guardar XML y estado de entrega. Mantener por separado el registro histórico de Mercado Pago.
5. Probar el proceso con un pago SPEI controlado antes de ofrecer el cobro al público. Verificar que el XML esté timbrado y consultable en SAT.

## Datos del cliente para CFDI 4.0

Solicitar únicamente los datos fiscales requeridos para el receptor: RFC, nombre/razón social, código postal del domicilio fiscal, régimen fiscal y uso del CFDI. Validar compatibilidad de régimen/uso con el catálogo SAT. No exigir Constancia de Situación Fiscal, ticket, número de pedido, teléfono, un correo electrónico obligatorio o el uso de un portal de autofacturación. La referencia de pago puede pedirse como dato opcional para localizar la transacción; no debe convertirse en requisito fiscal adicional.

El cliente puede enviar los datos por correo a **jreyesdev11@gmail.com** como canal de atención. El correo de destino para recibir una copia es opcional; debe ponerse a disposición el XML del comprobante y entregar la representación impresa/PDF cuando el cliente la solicite. No prometer un plazo de 24–72 horas: la orientación del SAT indica que no se debe condicionar la expedición a un portal y que debe emitirse en el momento correspondiente. El flujo de CHKDor todavía no timbra ni entrega CFDI automáticamente.

## Referencias oficiales

- [Artículo 29 del CFF: emisión y entrega del archivo digital](https://wwwmat.sat.gob.mx/articulo/86201/articulo-29)
- [Artículo 29-A del CFF: datos del receptor](https://wwwmat.sat.gob.mx/articulo/99662/articulo-29-a)
- [SAT: datos mínimos para solicitar factura y prácticas indebidas](https://www.sat.gob.mx/minisitio/Factura/solicita_consideraciones.htm)
- [SAT: criterio sobre expedición de factura y datos adicionales](https://wwwmatnp.sat.gob.mx/consulta/19561/conoce-el-criterio-no-vinculativo-sobre-expedicion-de-factura-electronica)

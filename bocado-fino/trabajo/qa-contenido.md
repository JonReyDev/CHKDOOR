# QA de contenido y SEO · Bocado Fino Catering

Revisión local aprobada de `web/index.html` frente a `brief.md`, `textos.md` y `seo.md`.

| Control | Resultado |
| --- | --- |
| HTML y encabezados | `HTMLParser` comprobó el anidamiento de las etiquetas y la unicidad de los identificadores. El documento usa `lang="es-MX"` y un solo H1. Los H2 y H3 coinciden en texto y orden con `seo.md`. |
| Metadatos y JSON-LD | Coinciden el título, la descripción y las etiquetas Open Graph previstas para la versión local. `json.loads` analizó el bloque JSON-LD, que coincide con el marcado previsto para el servicio, proveedor, teléfono y ambas zonas. |
| Navegación interna | Los enlaces Inicio, Menú y Cotización resuelven a `#inicio`, `#menu` y `#cotizacion`. Cada referencia `aria-labelledby` corresponde a un identificador único. |
| Destinos de contacto | «Pedir cotización» y «Enviar mensaje» apuntan a `https://wa.me/525517612332`. «Llama al 55 1761 2332» apunta a `tel:+525517612332`. Ambos destinos coinciden con el brief y con el teléfono del JSON-LD. |
| Imagen | `img/mesa-bocado-fino.webp` existe y se identificó como WebP de 1440 × 960 px y 166 880 bytes. Las dimensiones declaradas coinciden. El alt «Mesa con bocadillos, cuernitos y hojaldras.» sigue `seo.md` y `textos.md`. El pie visible indica «Imagen ilustrativa». |
| Contenido | Coinciden marca, productos, zona y texto de cotización. El sitio pide fecha, municipio y cantidad aproximada. No se encontraron promesas sobre ingredientes, rellenos, precios, entregas, mínimos ni tiempos, ni nombres de terceros en texto o metadatos publicados. |

La comprobación del contacto se limitó a los destinos escritos y su coincidencia con el brief. La consulta HTTP de `wa.me` falló en este entorno. No se envió ningún mensaje ni se llamó.

La URL pública sigue por confirmar. `canonical`, `og:url` y `og:image` quedan pendientes de contar con URLs públicas definitivas.

## Actualización con los dos menús

Se cotejaron los cinco nombres, las cuatro descripciones, el precio unitario de $12.50 y los tres paquetes contra los menús proporcionados. Las cantidades de los paquetes suman 24, 50 y 12 piezas respectivamente. Se conservó la cotización al 55 1761 2332.

Se verificó que el HTML muestra $13.00 por pieza y que los precios corresponden a 13 × 24 = 312, 13 × 50 = 650 y 13 × 12 = 156 pesos.

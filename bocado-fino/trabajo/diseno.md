# Diseño de Bocado Fino Catering

Una página de fondo marfil, con titulares de serif marcado y una fotografía amplia de la mesa. La portada, el menú y la cotización comparten el mismo margen izquierdo. El teléfono es la acción principal desde el encabezado hasta el cierre.

## Paleta

| Color | Hex | Uso |
| --- | --- | --- |
| Marfil | `#FAF6ED` | Fondo principal, texto claro en el cierre |
| Verde pino | `#223B31` | Marca, títulos, fondo del cierre y botón principal |
| Carbón | `#272620` | Texto corrido |
| Oliva gris | `#575A4E` | Datos secundarios y pie de imagen |
| Terracota | `#9A452C` | Enlaces en fondo marfil e indicadores de foco |
| Arena | `#DED0B8` | Divisiones decorativas |
| Miel | `#F0CB88` | Botón e indicador de foco en el cierre verde |

Usar superficies de color plano. Botón principal con marfil sobre verde pino. En el cierre, verde pino sobre miel. Los enlaces en línea se subrayan y el foco visible lleva un contorno de 2 px con separación de 3 px.

## Tipografía

| Uso | Familia y alternativas locales | Escala |
| --- | --- | --- |
| Marca, titulares y nombres de productos | `"DM Serif Text", Georgia, "Times New Roman", serif` | Portada de 44 a 84 px según el ancho, títulos de sección de 32 a 52 px y productos de 28 a 38 px. Peso 400, interlínea de 1 a 1.08. |
| Navegación, texto corrido, botones y datos | `"DM Sans", system-ui, -apple-system, "Segoe UI", sans-serif` | Texto de 16 a 18 px con interlínea 1.55. Navegación de 15 px, datos secundarios de 14 px y botones a 16 px con peso 600. |

Conservar la altura natural de los bloques cuando se usen las fuentes alternativas. Cargar los pesos 400 y 600 de DM Sans y el 400 de DM Serif Text si están disponibles.

## Escritorio

Contenedor de hasta 1200 px, márgenes mínimos de 40 px a cada lado y separación de 88 a 112 px entre secciones. Aplicar la composición de escritorio desde 880 px.

1. **Encabezado.** Marca a la izquierda y enlaces al menú y a cotización alineados a la derecha en una sola fila. La cotización lleva contorno verde. Una línea arena separa el encabezado de la portada.
2. **Portada.** Repartir el ancho en una columna de texto del 38 % y una de foto del 62 %, con 40 px de separación descontados del reparto. Alinear el texto a la izquierda y a media altura de la foto. Colocar titular, descripción breve y botón de llamada en ese orden. Mostrar la mesa en formato 3:2 desde `img/mesa-bocado-fino.webp`, con el pie «Imagen ilustrativa» debajo, alineado al borde de la imagen. Mantener a la vista las tres preparaciones.
3. **Menú.** Situar el título en una columna izquierda que ocupe cerca de un tercio del ancho. En la derecha, disponer bocadillos, cuernitos y hojaldras en tres entradas verticales divididas por líneas arena. Cada entrada tiene el nombre destacado y, debajo, la descripción si la versión aprobada la incluye. Usar un solo fondo marfil para el bloque.
4. **Cierre de cotización.** Franja verde pino de ancho completo. Dentro del contenedor compartido, disponer el titular y la zona de servicio a la izquierda. A la derecha, poner la indicación sobre fecha, municipio y cantidad aproximada junto al botón de llamada. Mostrar el número 55 1761 2332 y usar `tel:+525517612332` en los botones de llamada.
5. **Pie.** Volver al fondo marfil, con marca y zona en los extremos del contenedor. Separar el contenido con una línea arena y alinearlo a la izquierda en su propia columna.

## Móvil y tableta

Aplicar una sola columna por debajo de 880 px, con 20 px de margen lateral en teléfonos y 32 px en tabletas. Usar 56 a 72 px entre secciones y mantener al menos 44 px de altura en los controles.

1. **Encabezado.** Conservar marca, menú y cotización visibles. Si el ancho es inferior a 420 px, colocar la marca en la primera línea y los dos enlaces en una segunda fila.
2. **Portada.** Presentar titular, descripción y llamada antes de la mesa. La foto ocupa todo el ancho del contenido, conserva su proporción y lleva el pie debajo. El titular puede saltar de línea según el ancho disponible.
3. **Menú.** Título encima de las tres entradas. Mantener los nombres, sus descripciones aprobadas y las líneas divisorias en un mismo eje. Dar al menos 20 px de espacio vertical a cada entrada.
4. **Cierre de cotización.** Apilar titular, zona, indicación y botón. Mantener la franja verde de borde a borde y el botón de color miel a todo el ancho del contenido en teléfonos.
5. **Pie.** Apilar marca y zona, alineadas a la izquierda.

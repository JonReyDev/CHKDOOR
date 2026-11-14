# QA visual de Bocado Fino Catering

Revisión de `web/index.html` contra `trabajo/brief.md` y `trabajo/diseno.md`, con inspección directa de `web/img/mesa-bocado-fino.webp`. Los tamaños de esta tabla se deducen del CSS con un tamaño base de 16 px.

| Aspecto | Escritorio de 1440 px | Móvil de 390 px |
| --- | --- | --- |
| Contenedor | 1200 px, con 120 px de margen a cada lado | 350 px, con 20 px de margen a cada lado |
| Encabezado | Marca y navegación en la misma fila | Marca en la primera fila y navegación debajo. Los dos enlaces caben en el ancho previsto. |
| Portada | Columnas de 440,8 y 719,2 px, con 40 px de separación. Titular de aproximadamente 74 px. | Una columna con título de 44 px. El enlace de cotización precede a la imagen. |
| Encuadre | Imagen de aproximadamente 719 × 479 px | Imagen de aproximadamente 350 × 233 px |
| Menú y cierre | Menú editorial en dos columnas, seguido de la franja de cotización en dos columnas | Menú y cotización apilados. Botón de mensaje de 350 px y enlace de llamada visible debajo. |

- El WebP mide 1440 × 960 px y coincide con las dimensiones declaradas en el HTML. Los tres grupos de preparaciones se distinguen en el original. La imagen ocupa el ancho natural de su columna con `height: auto`, así que conserva el encuadre, y el pie «Imagen ilustrativa» queda fuera de la foto.
- Las reglas de rejilla, márgenes y anchos no indican desborde horizontal a 1440 o 390 px con el tamaño base. Los enlaces de encabezado y teléfono tienen altura mínima de 44 px y los botones principales, de 48 px. El CSS proporciona un contorno específico para el foco de teclado sobre cada fondo.
- El contraste calculado es de 14,06:1 para carbón sobre marfil, 11,20:1 para verde pino y marfil, 6,54:1 para oliva sobre marfil, 5,97:1 para terracota sobre marfil y 7,83:1 para pino y miel. Los textos superan 4,5:1. Las reglas arena sobre marfil alcanzan 1,41:1 y sirven como divisiones decorativas.
- Las familias DM Serif Text y DM Sans se declaran sin archivos adjuntos ni carga externa. La presentación habitual dependerá de Georgia y la fuente de interfaz del sistema. La envoltura exacta del titular varía según la fuente y queda por confirmar en navegador.

No se detectaron defectos bloqueantes en la revisión estática. Queda pendiente abrir la página renderizada a ambos anchos para confirmar reflujo, foco de teclado y navegación. El entorno bloqueó el servidor local y el navegador rechazó la apertura directa del archivo. La inspección visual se limitó al WebP y no se generaron capturas de la página.

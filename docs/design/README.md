# Diseño de HollyShow

## Vigente: la línea de Holly Tracks y Holly Mixer, en oscuro y claro

El canvas y su mapa de pantallas están en `docs/DESIGN_SYNC.md`. El código manda: `packages/ui/src/tokens.css` y `components.css`. Los valores salen de Holly Tracks (`Theme.console`, `Metrics`, `Typography`)
y del tema de Holly Mixer. Los mockups de abajo muestran la estructura de las pantallas, pero sus colores y fuentes son los anteriores.

- **Temas**: oscuro y claro de «Console», el tema por defecto de Holly Tracks: el mismo violeta en los dos. Se eligen en Ajustes > Apariencia e idioma: Sistema, Claro u Oscuro. Por defecto, oscuro: el culto se opera en salas oscuras y ni una actualización ni el modo del sistema deben encender la cabina sin que alguien lo pida. Se guarda en `ui.theme`; `lib/appearance.ts` pone `data-theme` en la ventana del operador antes del primer cuadro. El celular tiene el suyo, con un botón de sol o luna, también oscuro por defecto. **El proyector y el escenario no tienen tema**: el escenario se lee a metros, de cara al público, y una pantalla blanca ahí deslumbra e ilumina la plataforma.
- **Colores solo por token** (`--hs-*`), nunca escritos en un componente: es lo que hace que un tema nuevo funcione. `tokens.test.ts` comprueba el contraste AA de los dos temas. El claro es gris frío (`Theme.consoleLight`) y no el cálido «Daylight», que se usó hasta el 28 de diciembre de 2026: con Daylight el violeta de la marca se volvía tinta negra y las dos apps no parecían la misma. Se oscurecen un punto el borde de campo (#7A8190), «conectado» (#0B6A87) y los tonos de sección sobre los que se escribe.
- **Superficies** de grafito (oscuro): fondo #0E1013, barra y panel lateral #16191E, superficie #1F2226, tarjeta #2A2D31, control #3F434C.
- **Acento** violeta #8C7BFF: selección y acción principal. **Ámbar** #F5B544: algo espera o pide atención. **Cian** #4DC7EB: hay un equipo conectado.
- **En vivo** sigue en rojo (#D93636) y **preview** en azul (#2563D9): son estados que el operador ya conoce.
- **Botones** (`Button`, `IconButton` y `ButtonGroup` en `packages/ui`). Cinco tipos, según lo que hacen y no según dónde están:
  - **Principal** (`primary`): relleno de acento. La acción del lugar, una a la vez.
  - **Secundario** (por defecto): cualquier otra acción. Es una tecla: relleno propio y borde fino, más clara que toda superficie.
  - **Crear** (`soft`): tinte de acento. Agrega algo: un momento, una canción, una sección, un cronómetro, un tema.
  - **Silencioso** (`ghost`): sin caja. Solo dentro de una fila o una barra de herramientas, junto a otros iguales.
  - **Peligro** (`danger`): tinte rojo. Borra o expulsa.
  - Cada tipo define fondo, hover, presionado, borde y tinta (`--btn-*`); presionado baja la luz y la escala a 0,98; el foco es un anillo de acento de 2 px; deshabilitado queda plano, sin relleno y legible; encendido (`aria-pressed`) lleva tinte y borde de acento, y en la pantalla el color de su estado (Negro rojo, Sin texto y Logo ámbar).
  - **Conjuntos** (`ButtonGroup`): lo que se usa junto se dibuja como una pieza. Negro, Sin texto y Logo; versículo anterior y siguiente. **Anterior y Siguiente de Culto no**: son dos botones separados, del mismo ancho y en el mismo sitio en todos los estados; desactivados conservan fondo y borde y solo se apaga el texto.
  - **Campo con botón** (`.hs-combo`): el mensaje al escenario es una sola pieza con su botón dentro. Lleva el borde de una tecla, no el de un campo: lo identifican su icono, su texto y su botón.
- **Densidad de escritorio**, porque el operador trabaja con ratón y teclado: 34 px botones, campos y teclas de pantalla; 28 px los pequeños, los iconos de fila y los chips; 38 px Anterior y Siguiente. Las alturas son los tokens `--hs-control*` al inicio de `components.css`: ninguna pantalla escribe las suyas. Con pantalla táctil (`pointer: coarse`) vuelven a 44, 48 y 56 px. El celular no carga ese archivo y conserva sus objetivos de 44 px o más.
- **Aire**: los controles son bajos y lo que hay entre ellos no. Tokens en `components.css`: `--hs-gap-tight` 8 (partes de un control), `--hs-gap` 12 (controles vecinos), `--hs-gap-group` 20 (filas de un grupo), `--hs-gap-section` 28 (grupos), `--hs-pad-panel` 20 y `--hs-pad-card` 22 × 24. Botones con 14 px a los lados (11 los pequeños); campos y buscadores, 14.
- **Columna de Preparada**: 8 px entre todos sus controles y 10 bajo la imagen, donde asoma su marco. Todo ocupa el ancho de la columna, también «Agregar cronómetro». La imagen de En vivo mide 248 px más de ancho que la preparada: así, sin cronómetros, la columna termina a la altura de esa imagen. Sin nada preparado, lo próximo llena el marco, atenuado, con su nombre y «Preparar» en una barra al pie.
- **Iconos**: un solo juego, `packages/ui/src/icons.tsx` (24 px de base, trazo de 2). Acompañan al texto; un botón de solo icono lleva `aria-label`. Negro, Sin texto y Logo llevan icono y palabra.
- **Avisos**: `Notice` donde ocurrió el problema; toast (sonner, `useToasts`) para lo que no tiene sitio propio. Los dos dicen qué pasó y qué hacer; el texto técnico va al final y en pequeño (`lib/errors.ts`). Éxito 4 s, información 5 s, advertencia y error 12 s, siempre con botón de cerrar. Salen arriba al centro, bajo la barra, anchos (560 px) y bajos: tapan un título, nunca la cinta, el orden del culto ni las teclas de proyección, y no toman el foco. Lo que borra datos pregunta con `ConfirmDialog`, con el foco en Cancelar.
- **Movimiento**, como en Holly Tracks: explica de dónde viene algo y nunca retrasa una acción. Pulsar 0,1 s (escala 0,98); selección 0,15 s; diálogos, panel y avisos 0,24 s. Lo que está en vivo cambia en el mismo cuadro; un anillo de 0,35 s solo acompaña. Nada se repite salvo el indicador de trabajo en curso. Con movimiento reducido solo quedan fundidos de 0,12 s.
- **Radios** en el escritorio: 8 control, 10 tarjeta, 12 sección, 14 diálogo. Interruptor cuadrado de 34 × 20.
- **Tipografía**: Barlow para el texto y Barlow Condensed, con cifras de ancho fijo, para horas, claves y PIN. Geist Mono queda solo donde las letras deben alinearse (letra con acordes, huella).
- **Secciones** con los tonos de Holly Tracks: verso violeta, precoro lila, coro rosa, puente cian, resto gris.
- **Control remoto**: botón siempre visible en la barra superior, con estado, que abre un panel (`operator/remote`). Ajustes > Control remoto muestra lo esencial y pliega lo avanzado.
- **Culto**: tres zonas sin tarjetas ni columnas pintadas. A la izquierda la línea de tiempo; al centro En vivo, grande, con Negro, Sin texto y Logo pegados, y a su lado la preparada con Anterior y Siguiente; abajo, a todo el ancho, la cinta. «Mostrar en pantalla» aparece sobre la preparada solo cuando no es la que mostraría Siguiente (`takeOffered`, la misma regla que `next_target` en Rust). Mientras algo tapa la pantalla, una franja ámbar sobre el monitor dice qué es y cómo volver; va encima de la imagen para que ningún botón se mueva bajo el dedo.
- **La cinta** (`operator/ribbon`, `lib/ribbon.ts`): la canción como bloques de sección, en el orden en que se canta. Es la misma en Culto (moverse) y en Canciones (ordenar y elegir qué editar). El color de la sección va en el borde del bloque; en vivo y preparada se dicen con marco, icono y nombre accesible. Una miniatura nunca mide menos de 138 px: si no caben, la cinta se desplaza y sigue a la diapositiva en vivo. Su letra se dibuja lo más grande posible y de un pasaje solo el comienzo: sirve para reconocerla, no para revisar cómo queda; eso lo dicen los monitores.
- **Seguir a Holly Tracks**: encabezado de la cinta (`operator/follow`). Un estado, una razón y una acción principal de 38 px; `followView.ts` decide cuál. Neutra si no hay nada que hacer, cian mientras sigue, ámbar si la letra no avanza y debería. Con una sola acción mide siempre lo mismo: se pausa con un clic en una diapositiva y nada puede moverse antes del segundo clic.
- **Sincronizar con Capo** vive en Canciones (`operator/capo`), con última vez, progreso, resultado y error en el mismo sitio. Ajustes > Capo solo conecta y desconecta.
- **Palabras**: las del culto, no las del oficio, y cada botón dice lo que hace: «Bloquear» / «Bloqueado» (antes «Modo culto»), «Cultos» (antes «Plantillas») y «Corregir diapositiva» (antes «Editar en vivo»). Preparada (no «preview»), Mostrar en pantalla, Sin texto (no «limpiar»), elegir letra (no «vínculo»). La misma acción se llama igual en el escritorio y en el celular.
- **Orden del culto**: una línea de tiempo. Arriba el reloj, inicio y término; cada momento es un nodo con su hora, y el que está en vivo muestra cuánto lleva.
- **Salidas en la barra** (`lib/outputs.ts`): verde solo si la ventana está abierta en un monitor. «Proyector sin abrir» y «sin pantalla» van en ámbar, y el primero se abre al pulsarlo. Una salida apagada, o el escenario cerrado, queda en gris.
- **Estado de la salida** (`lib/outputHealth.ts`): sin barra inferior. fps, fotogramas perdidos, CPU y memoria están en Ajustes > Salidas; si en el último minuto se pierden 3 fotogramas o más, o bajan de 24 por segundo, «Proyector» se pone ámbar en la barra superior de cualquier pantalla.
- **Cambios sin guardar** (`operator/Unsaved.tsx`): una sola guarda entre los enlaces y el router. Canciones y Temas declaran sus cambios con `useUnsaved`; al salir se pregunta Seguir editando, Descartar o Guardar, con el foco en la primera.
- **Vista previa y Preparada** no son lo mismo: el ojo y el marco azul son solo de lo que está preparado. En Biblia el versículo elegido es «Lo próximo», con borde neutro, hasta que se prepara.
- **Biblia** usa la cuadrícula de Culto. Un clic en la cinta de versículos solo elige; la tecla principal dice «Mostrar en pantalla» y pasa a «Siguiente» cuando lo elegido sigue a lo que está en pantalla. Las flechas solo funcionan entonces: continúan una lectura, nunca la empiezan.
- **Celular horizontal** (rol operador): lista a la izquierda y teclas a la derecha, siempre a la vista. La miniatura se oculta, porque la lista ya marca lo que está en vivo, salvo que lo que se ve no sea del culto.
- **Páginas** (Canciones, Temas, Ajustes): tarjetas con un título cada una, acciones en una barra fija y vista previa siempre a la vista. Ajustes usa una columna de 660 px.
- **Temas** muestra el tema abierto en grande y todos como cinta, con la misma muestra. Los controles van en pestañas (Fondo, Letra, Márgenes, Transición) para que la vista previa no se pierda al desplazarse.
- **Ajustes** dice en el menú cómo está cada sección (`useSectionStatus`): casi siempre se entra solo a comprobar. En ámbar, lo mismo que avisa la barra superior.
- **Proyectar** es la acción principal del editor de canciones: guarda lo pendiente, muestra la primera diapositiva y pasa a Culto. Con algo ya en pantalla no basta una pulsación: un diálogo dice qué se ve y qué se verá, con el foco en Cancelar y la salida «Solo preparar». Elegir una canción en una lista o en la búsqueda nunca proyecta: solo prepara. Ver una letra no exige armar un culto; sin culto abierto, lo primero que se ofrece es «Elegir una canción».
- **Estados vacíos**: dicen qué hacer y, si se puede, lo ofrecen ahí mismo. Preparada sin nada muestra la diapositiva que viene (`suggestNext`) con «Preparar»; «Siguiente» muestra justo lo anunciado (`goNext`); conserva su tamaño para que Anterior y Siguiente no se muevan. En vivo vacío explica cómo mostrar algo y no se pinta de rojo. En listas y tarjetas, `EmptyState row`: una línea de borde punteado con la forma de lo que irá ahí. «Anterior» y «Siguiente» se apagan cuando no llevan a ninguna parte (`canMove`, las reglas de Rust).
- La salida al proyector y los temas no cambian. `Stage.tsx` fija sus propios valores, que son los de «Console»; el tamaño de la letra y los acordes no cambia.

## Mockups anteriores

Mockups de referencia (formato `.dc.html`: HTML con plantillas `{{...}}`, `<sc-for>`, `<sc-if>`).
Lienzo vivo: https://claude.ai/artifact/UXqmjijRUpyg7iycfHYxjr

| Archivo | Pantalla |
|---|---|
| `Main.dc.html` | Sistema de diseño «Cabina nocturna»: colores, tipografía, componentes |
| `Operator.dc.html` | Ventana del operador — culto en vivo |
| `Bible.dc.html` | Operador — Biblia multiversión |
| `SongEditor.dc.html` | Operador — editor de canción |
| `OutputLyrics.dc.html` | Salida al proyector — letra |
| `OutputBible.dc.html` | Salida al proyector — Biblia en paralelo |
| `Stage.dc.html` | Stage display (escenario) |
| `SettingsFeatures.dc.html` | Retirado: la sección Funciones ya no existe; el control remoto se enciende desde el botón Remoto |
| `Remote.dc.html` | Remoto (celular) — operador |
| `RemoteBible.dc.html` | Remoto — Biblia (rol Pastor) |
| `Congregation.dc.html` | Vista de congregación en el celular |

Tokens: fondo #0F1115, superficie #171A21, elevada #1F232C, borde #2A2F3A, texto #E8EAF0, secundario #9AA3B2,
ámbar #F2B544 (texto sobre ámbar #1A1405), en vivo #D13438 (borde #FF6369), preview #2563D9 (borde #5B9BFF), OK #2FA36B.
Fuentes: Geist (UI), Geist Mono (datos), Archivo (proyección).

Refinamiento: pulsación táctil (`translateY(1px) scale(.98)`), easing `cubic-bezier(.16,1,.3,1)`, sombras teñidas del fondo, respeta `prefers-reduced-motion`.

## Segunda pasada (profundidad)

- Tipografía de interfaz: **Geist** + **Geist Mono** (cifras, horas, atajos). Archivo se mantiene solo para marca y proyección; Instrument Sans y JetBrains Mono siguen cargadas porque los temas de proyección pueden nombrarlas.
- Barra superior de una sola fila; el título del culto y los pills se condensan por debajo de 1280 px.
- Orden del culto sin tarjetas: filas con línea fina y un riel lateral (ámbar = seleccionado, rojo = en vivo).
- Monitores: En vivo es el protagonista (anillo rojo tintado); Preview pasa a una tira compacta. Transporte en dos niveles: «Anterior» + «Siguiente» (primario) y «Preview → En vivo» debajo, sin saltos de línea.
- Diapositivas: marco más suave, elevación al pasar el cursor, anillo tintado para en vivo / preview.
- Listas (canciones, secciones de Ajustes) comparten el lenguaje de filas planas con riel ámbar; el contenido de Ajustes se limita a 860 px.
- Columna derecha: secciones separadas por línea fina con etiqueta en versalitas (sin tarjetas anidadas; reflejado en `Operator.dc.html`); acciones de fila compactas y sin borde.
- Acciones destructivas en barras de edición: contorno rojo tenue hasta el hover.
- Diapositivas: franja superior por tipo de sección (verso pizarra, coro ámbar, pre-coro azul, puente arcilla), tonos apagados.
- Biblia: el campo de referencia es el más grande de la app (26 px), porque es lo primero que se usa.

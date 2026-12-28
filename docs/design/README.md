# Diseño de HollyShow

## Vigente: «Console», la línea de Holly Tracks y Holly Mixer

El canvas y su mapa de pantallas están en `docs/DESIGN_SYNC.md`. El código manda: `packages/ui/src/tokens.css` y `components.css`. Los valores salen de Holly Tracks (`Theme.console`, `Metrics`, `Typography`)
y del tema de Holly Mixer. Los mockups de abajo muestran la estructura de las pantallas, pero sus colores y fuentes son los anteriores.

- **Superficies** de grafito: fondo #0E1013, barra y panel lateral #16191E, superficie #1F2226, tarjeta #2A2D31, control #3F434C.
- **Acento** violeta #8C7BFF: selección y acción principal. **Ámbar** #F5B544: algo espera o pide atención. **Cian** #4DC7EB: hay un equipo conectado.
- **En vivo** sigue en rojo (#D93636) y **preview** en azul (#2563D9): son estados que el operador ya conoce.
- **Controles** sin borde, con relleno. **Densidad de escritorio**, porque el operador trabaja con ratón y teclado: 30 px botones, campos y pestañas; 26 px iconos, chips y botones secundarios; 32 px Negro, Limpiar y Logo; 38 px Anterior y Siguiente; texto de 13 px. Las alturas son los tokens `--hs-control*` al inicio de `components.css`: no se escriben en otra parte. Con pantalla táctil (`pointer: coarse`) vuelven a 44, 48 y 56 px. El celular no carga ese archivo y conserva sus objetivos de 44 px o más.
- **Radios** en el escritorio: 7 control, 10 tarjeta, 12 sección, 14 diálogo. Interruptor cuadrado de 34 × 20.
- **Tipografía**: Barlow para el texto y Barlow Condensed, con cifras de ancho fijo, para horas, claves y PIN. Geist Mono queda solo donde las letras deben alinearse (letra con acordes, huella).
- **Secciones** con los tonos de Holly Tracks: verso violeta, precoro lila, coro rosa, puente cian, resto gris.
- **Control remoto**: botón siempre visible en la barra superior, con estado, que abre un panel (`operator/remote`). Ajustes > Control remoto muestra lo esencial y pliega lo avanzado.
- **Operador**: En vivo es lo primero del panel derecho y lleva pegados Negro, Limpiar y Logo; debajo, Anterior y Siguiente; después Preview, junto a su botón «Preview → En vivo». Mensaje y cronómetros van al final y ocupan lo mínimo mientras no se usan.
- **Diapositivas**: cada una tiene un pie con la clave de la sección en su color, su nombre y su número. En vivo y preview pintan el pie entero y lo dicen con texto, no solo con color. El celular usa el mismo criterio en su lista.
- **Orden del culto**: arriba, el nombre del culto y si está guardado; cada fila lleva hora, icono del tipo y título; abajo, inicio, total y término.
- **Páginas** (Canciones, Temas, Ajustes): tarjetas con un título cada una, acciones en una barra fija y vista previa siempre a la vista. Ajustes usa una columna de 660 px.
- **Pantalla vacía**: un monitor sin contenido no se pinta de rojo ni de azul.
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
- Biblia: campo de referencia con la misma superficie que el resto de inputs; etiquetas de panel en versalitas con línea fina.

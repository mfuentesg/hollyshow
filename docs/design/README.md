# Diseño de HollyShow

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
| `SettingsFeatures.dc.html` | Ajustes → Funciones: flag que activa el control remoto/congregación (apagado por defecto; HDMI no lo necesita) |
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

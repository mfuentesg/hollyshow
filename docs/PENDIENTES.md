# Pendientes

Actualizado el 29 de diciembre de 2026.

## Abierto tras la revisión final

- [ ] Probar con un cable real: al desconectar y reconectar el proyector queda en negro y «Negro» lo libera.
- [ ] Probar con un proyector conectado el aviso «Proyector sin abrir».
- [x] La pregunta por cambios sin guardar no sale al cerrar la ventana de HollyShow.
- [x] Desde el celular, sin nada en pantalla ni preparado, «Siguiente» empieza por el primer momento del culto y no por el elegido en el computador.

## Sin probar en la vida real

- [ ] Seguir a Holly Tracks con la música sonando en la app instalada («La visión»): que la letra cambie con la sección, pausar, retomar y que la canción se agregue sola al culto.
- [ ] Sincronizar desde Canciones después de corregir una letra en Capo.
- [ ] Que una persona sin conocimientos técnicos muestre una canción sin ayuda.
- [ ] Recorrido con VoiceOver.
- [ ] Proyector real y pantalla de escenario.
- [ ] Los fondos animados en el proyector: fluidez y que la letra se lea.
- [ ] Un ítem de imagen en la cinta de Culto.
- [ ] Aviso de cuadros perdidos: «Proyector» se pone ámbar con 3 o más en un minuto o menos de 24 por segundo. Los umbrales son una estimación; ajustarlos con un equipo real.
- [ ] Instalación y uso en Windows (donde se usará principalmente).
- [ ] Control remoto desde un iPhone real. En el Mac, `dns-sd -B _hollyshow._tcp` no mostraba la app (posible permiso de red local, sin confirmar).

## Para decidir

**Pantallas por recomponer**, en el orden recomendado:

- [x] **Biblia**: el capítulo como cinta de versículos abajo; En vivo y lo próximo arriba, como en Culto; un solo campo de referencia, grande; versiones y disposición en el encabezado de la cinta. Se quitaron «Palabras de Jesús en rojo» y «Mostrar derechos», que solo cambiaban la vista previa y no el proyector.
- [x] Después de mostrar un pasaje suelto desde Biblia, «Siguiente» en Culto o en el celular puede saltar al primer momento del culto (regla de `next_target` en `reducer.rs`, anterior a este rediseño). Que vuelva a donde iba. (hecho: retoma donde iba)
- [x] **Temas**: vista previa grande, temas como cinta de miniaturas y los controles a la derecha, un grupo a la vez: fondo, letra, márgenes y transición.
- [x] **Ajustes**: contenido junto al menú, no centrado, y el estado de cada sección en el menú («2 equipos», «Sincronizado hace 5 minutos»), en ámbar si espera algo de la persona.

- [x] **Avisos emergentes:** se quedan arriba al centro, más anchos y bajos para terminar antes de la imagen en vivo. Abajo a la izquierda taparían el orden del culto y la cinta, que se pulsan; arriba solo tapan un título.

**Nombres y comportamiento**, propuestas de la revisión de experiencia sin aplicar:

- [x] «Proyectar» muestra la primera diapositiva de la canción. Si la congregación ya está viendo algo, pregunta antes y ofrece «Solo preparar».
- [x] «Modo culto» ahora es «Bloquear» (y «Bloqueado» mientras lo está): dice lo que hace.
- [x] «Plantillas» ahora es «Cultos», y abre primero los guardados.
- [x] «Editar en vivo» ahora es «Corregir diapositiva»: ya no se confunde con «Editar».
- [ ] Reanudar el seguimiento solo al quitar Negro, sin pulsar «Retomar».
- [ ] Ocultar la franja de Holly Tracks a quien no lo usa.
- [ ] Atajo de teclado para «Retomar».
- [x] Tema claro: gris frío, el «Console» claro de Holly Tracks. Conserva el violeta y deja las dos apps iguales en claro y en oscuro.

## Canciones y sincronización

- [x] Capo entrega las partes y el orden de cada canción, y HollyShow las usa (50 canciones, 315 partes).
- [ ] Ensayar con Holly Tracks una canción completa, con conteo previo, y ajustar «Adelantar la letra».
- [x] Holly Tracks: «Vincular con Capo» y `capoSection` (según esa sesión, instalado en Mac e iPhone; commits sin subir).
- [ ] Probar el vínculo de punta a punta: vincular una canción en Holly Tracks y ver que HollyShow siga sus partes.
- [ ] Corregir en Capo las indicaciones que salen en pantalla: «Glorioso Día», «Rey de reyes» y «Dios Poderoso» (intro con «Guitarra»), «In Jesus name» (acordes del corte), «El Dios Que Adoramos» (tablatura), «Eres Todo Poderoso» («-VERSES-», «(Pre-choro)») y «Vasijas rotas» («Key: G»).
- [ ] Corregir en Capo las canciones sin letra o mal formateadas. El detalle está en `~/Documents/hollyshow-canciones-por-corregir.md`, en el equipo donde se generó.
- [ ] Avisar en la app, canción por canción, qué secciones no calzan.
- [ ] La sincronización no detecta canciones borradas en Capo ni las que quedaron fuera del alcance del token.
- [ ] Una reimportación completa (al cambiar el importador) pisa los cambios hechos en HollyShow sobre canciones de Capo.
- [ ] El escenario ya no muestra acordes, porque se importa solo la letra.

## Para más adelante

Ideas vistas en FreeShow, dejadas para después (detalle en `superpowers/specs/2026-12-29-park-streaming-design.md`): avisos sobre la diapositiva, cuenta regresiva que avance en pantalla, anuncios en bucle, recordar salidas y miniaturas por pantalla. El streaming (OBS) está apagado.

## Textos e interfaz

- [x] El control remoto del celular decía «Preview» y «Slides» en español: ahora «Preparada» y «Diapositivas».
- [x] Culto y Canciones con aspecto apagado: se recompusieron alrededor de una cinta de secciones (dirección A del canvas).
- [x] Botones y controles dispares: un solo sistema (principal, secundario, crear, silencioso y peligro) en toda la app, columna derecha de Culto recompuesta y estados vacíos con una salida.
- [x] Revisión de diseño: proyector sin abrir en ámbar, cambios sin guardar, «Siguiente» igual a «Lo próximo», vista previa de Biblia, celular horizontal y orden del culto con Tab.
- [x] Desde el celular, con nada en pantalla ni preparado, «Siguiente» empieza por el primer momento del culto y no por el que se mira en el computador.
- [x] La pregunta por cambios sin guardar no aparece al cerrar la ventana de HollyShow.
- [ ] Con el formulario de cronómetro abierto en una ventana baja, la columna derecha se desplaza y puede tapar parte de «Anterior» y «Siguiente» hasta cerrarlo. El teclado sigue funcionando.
- [ ] El celular conserva sus botones anteriores: no usa este sistema.
- [ ] Algunos textos generados por Rust («Sin título», créditos de imágenes) están solo en español.
- [ ] El celular no recibió el aire ni las animaciones nuevas.
- [ ] La barra de título de macOS no sigue el tema de la app.
- [ ] Canvas de diseño sin tableros para: medios, importación, elección de letras para Holly Tracks, aviso de actualización y parte del tema claro.

## Distribución y seguridad

- [ ] La búsqueda de actualizaciones falla porque no hay ninguna versión publicada (ver `docs/RELEASE.md` y `docs/SIGNING.md`).
- [ ] Revocar el token de Capo que se compartió por chat y conectar con uno nuevo.

## En pausa

- [ ] Televisores por Wi-Fi: el PR #2 ya está en `main` (una TV con navegador muestra la salida en `/output/<id>`, ver la guía). Falta probarlo en un televisor real. El Roku probado no lo permite sin una app.
- [ ] Los fondos e imágenes (`/media/<id>`) se entregan en la red local sin emparejar a quien conozca el id.

# Pendientes

Actualizado el 30 de diciembre de 2026. Ordenados por etapas: cada una conviene cerrarla antes de la siguiente. Lo ya hecho
está en el historial de git.

## 1. Antes del próximo culto: probar con equipo real

- [ ] Ver en Ajustes › Holly Tracks la lista «Canciones por corregir». El 30/12 debía mostrar «A ti me rindo» (Verse 3, Verse 4, Bridge, Down Bridge), «Con Humildad» (Verse 2) y «Se Oye en las Naciones» (no está en HollyShow).
- [ ] Vincular una canción en Holly Tracks («Vincular con Capo») y ver que HollyShow siga sus partes.
- [ ] Ensayar esa canción completa, con conteo previo: que la letra entre a tiempo, pausar, retomar y que la canción se agregue sola al culto. Ajustar «Adelantar la letra».
- [ ] Con música: el paso solo entre diapositivas de una parte, y «Marcar tiempos» (marcar una canción, terminar y repetirla).
- [ ] Proyector y pantalla de escenario: desconectar y reconectar el cable (queda en negro y «Negro» lo libera), y el aviso «Proyector sin abrir».
- [ ] Fondos animados en el proyector: fluidez y que la letra se lea.
- [ ] ⌘Q y el botón de cerrar con una canción sin guardar: tienen que preguntar. ⌘Q desde el menú de macOS puede no dejarse interceptar.
- [ ] «Siguiente» desde el celular: empieza por el momento elegido en el computador y, tras un pasaje suelto, retoma donde iba.
- [ ] ⌘K con las canciones y versiones de la Biblia reales.
- [ ] Control remoto desde un iPhone real. En el Mac, `dns-sd -B _hollyshow._tcp` no siempre muestra la app (posible permiso de red local, sin confirmar).

## 2. Contenido y otras apps

- [ ] Corregir en Capo las indicaciones que salen en pantalla: «Glorioso Día», «Rey de reyes» y «Dios Poderoso» (intro con «Guitarra»), «In Jesus name» (acordes del corte), «El Dios Que Adoramos» (tablatura), «Eres Todo Poderoso» («-VERSES-», «(Pre-choro)») y «Vasijas rotas» («Key: G»). Lista completa: `~/Documents/capo-canciones-por-corregir.md`, enviada a la sesión de Capo.
- [ ] Corregir en Capo las canciones sin letra («Eres Fiel», «Grande es Dios») y los títulos que no calzan con Holly Tracks.
- [ ] Holly Tracks: subir sus commits locales. El tono por sección y los cambios de tempo quedaron pedidos para su editor.

## 3. Seguridad y distribución

- [ ] Revocar el token de Capo que se compartió por chat y conectar HollyShow con uno nuevo.
- [ ] Instalación y uso en Windows, donde se usará principalmente.
- [ ] Publicar una primera versión: mientras no haya ninguna, la búsqueda de actualizaciones falla (`RELEASE.md`, `SIGNING.md`).
- [ ] Los fondos e imágenes (`/media/<id>`) se entregan en la red local, sin emparejar, a quien conozca el id.
- [ ] Que una persona sin conocimientos técnicos muestre una canción sin ayuda.

## 4. Mejoras

**Canciones y Capo**

- [x] Avisar en la app, canción por canción, qué secciones no calzan: Ajustes › Holly Tracks lista las canciones por corregir.
- [x] La sincronización no detecta canciones borradas en Capo ni las que quedaron fuera del alcance del token.
- [x] Una reimportación completa (al cambiar el importador) pisa los cambios hechos en HollyShow sobre canciones de Capo.
- [x] Acordes de Capo: decidido no traerlos, para que no aparezcan por error.

**Operación**

- [x] Reanudar el seguimiento solo al quitar Negro, sin pulsar «Retomar».
- [x] Atajo de teclado para «Retomar».
- [x] Ocultar la franja de Holly Tracks a quien no lo usa.
- [x] Con el formulario de cronómetro abierto en una ventana baja, la columna derecha puede tapar parte de «Anterior» y «Siguiente».

**Interfaz**

- [x] El celular usa los mismos botones que el computador.
- [x] Algunos textos generados por Rust («Sin título», créditos de imágenes) están solo en español.
- [x] La barra de título de macOS no sigue el tema de la app.
- [x] Canvas de diseño: medios, importación, elegir letra, aviso de actualización y tema claro.
- [ ] Revisar a mano: un ítem de imagen en la cinta de Culto, el recorrido con VoiceOver (todos los controles ya tienen nombre) y los umbrales del aviso de cuadros perdidos (3 en un minuto o menos de 24 por segundo).

## Para más adelante (en pausa)

- Ideas vistas en FreeShow: avisos sobre la diapositiva, cuenta regresiva que avance en pantalla, anuncios en bucle, recordar salidas y miniaturas por pantalla (`superpowers/specs/2026-12-29-park-streaming-design.md`).
- Streaming (OBS): apagado.
- Televisores por Wi-Fi: una TV con navegador muestra la salida en `/output/<id>`. Falta probarlo en un televisor real; el Roku probado no lo permite sin una app.

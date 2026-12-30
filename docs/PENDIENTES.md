# Pendientes

Actualizado el 30 de diciembre de 2026. Ordenados por etapas: cada una conviene cerrarla antes de la siguiente. Lo ya hecho
está en el historial de git.

## 1. Antes del próximo culto: probar con equipo real

- [ ] Vincular una canción en Holly Tracks («Vincular con Capo») y ver que HollyShow siga sus partes.
- [ ] Ensayar esa canción completa, con conteo previo: que la letra entre a tiempo, pausar, retomar y que la canción se agregue sola al culto. Ajustar «Adelantar la letra».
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

- [ ] Avisar en la app, canción por canción, qué secciones no calzan. La parte de Capo está: al sincronizar avisa de partes repetidas y de un orden que no cuadra. Falta comparar con Holly Tracks sin que esté sonando, para lo que tendría que enviar su catálogo.
- [x] La sincronización no detecta canciones borradas en Capo ni las que quedaron fuera del alcance del token.
- [x] Una reimportación completa (al cambiar el importador) pisa los cambios hechos en HollyShow sobre canciones de Capo.
- [ ] El escenario ya no muestra acordes, porque se importa solo la letra. Para decidir: traerlos de Capo solo para el escenario.

**Operación**

- [x] Reanudar el seguimiento solo al quitar Negro, sin pulsar «Retomar».
- [x] Atajo de teclado para «Retomar».
- [x] Ocultar la franja de Holly Tracks a quien no lo usa.
- [x] Con el formulario de cronómetro abierto en una ventana baja, la columna derecha puede tapar parte de «Anterior» y «Siguiente».

**Interfaz**

- [ ] El celular conserva sus botones anteriores y su espaciado: pasarlo al sistema del computador es un rediseño, con tableros. Ya responde al tocar y aparece con suavidad.
- [x] Algunos textos generados por Rust («Sin título», créditos de imágenes) están solo en español.
- [x] La barra de título de macOS no sigue el tema de la app.
- [ ] Canvas de diseño sin tableros para: medios, importación, elección de letras para Holly Tracks, aviso de actualización y parte del tema claro.
- [ ] Revisar aparte: un ítem de imagen en la cinta de Culto, el recorrido con VoiceOver y los umbrales del aviso de cuadros perdidos (3 en un minuto o menos de 24 por segundo).

## Para más adelante (en pausa)

- Ideas vistas en FreeShow: avisos sobre la diapositiva, cuenta regresiva que avance en pantalla, anuncios en bucle, recordar salidas y miniaturas por pantalla (`superpowers/specs/2026-12-29-park-streaming-design.md`).
- Streaming (OBS): apagado.
- Televisores por Wi-Fi: una TV con navegador muestra la salida en `/output/<id>`. Falta probarlo en un televisor real; el Roku probado no lo permite sin una app.

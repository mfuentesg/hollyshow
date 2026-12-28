# Pendientes

Actualizado el 28 de diciembre de 2026.

## Sin probar en la vida real

- [ ] Seguir a Holly Tracks con la música sonando en la app instalada («La visión»): que la letra cambie con la sección, pausar, retomar y que la canción se agregue sola al culto.
- [ ] Sincronizar desde Canciones después de corregir una letra en Capo.
- [ ] Que una persona sin conocimientos técnicos muestre una canción sin ayuda.
- [ ] Recorrido con VoiceOver.
- [ ] Proyector real y pantalla de escenario.
- [ ] Instalación y uso en Windows (donde se usará principalmente).
- [ ] Control remoto desde un iPhone real. En el Mac, `dns-sd -B _hollyshow._tcp` no mostraba la app (posible permiso de red local, sin confirmar).

## Para decidir

Propuestas de la revisión de experiencia, sin aplicar:

- [ ] «Proyectar» solo prepara la canción: que muestre la primera diapositiva en pantalla.
- [ ] «Modo culto» bloquea ediciones: llamarlo «Bloquear».
- [ ] «Plantillas» también abre cultos guardados: llamarlo «Cultos».
- [ ] «Editar» y «Editar en vivo» se confunden: llamar al segundo «Corregir diapositiva».
- [ ] Reanudar el seguimiento solo al quitar Negro, sin pulsar «Retomar».
- [ ] Ocultar la franja de Holly Tracks a quien no lo usa.
- [ ] Atajo de teclado para «Retomar».
- [ ] Tema claro: se usa _Daylight_ (cálido); la alternativa de Holly Tracks es _Console claro_ (gris frío).

## Canciones y sincronización

- [ ] Corregir en Capo las canciones sin letra («Eres Fiel», «Grande es Dios») y las mal formateadas. El detalle está en `~/Documents/hollyshow-canciones-por-corregir.md`, en el equipo donde se generó.
- [ ] Alinear los nombres de sección entre Capo, Holly Tracks y HollyShow. Lo que no calza deja la diapositiva quieta.
- [ ] Avisar en la app, canción por canción, qué secciones no calzan.
- [ ] La sincronización no detecta canciones borradas en Capo ni las que quedaron fuera del alcance del token.
- [ ] Una reimportación completa (al cambiar el importador) pisa los cambios hechos en HollyShow sobre canciones de Capo.
- [ ] Las anotaciones para músicos («SOLO PIANO», «x2») siguen apareciendo en las diapositivas.
- [ ] El escenario ya no muestra acordes, porque se importa solo la letra.

## Textos e interfaz

- [x] El control remoto del celular decía «Preview» y «Slides» en español: ahora «Preparada» y «Diapositivas».
- [x] Culto y Canciones con aspecto apagado: se recompusieron alrededor de una cinta de secciones (dirección A del canvas).
- [ ] Recomponer Biblia, Temas y Ajustes con el mismo lenguaje. Por ahora comparten la barra superior y los controles.
- [ ] Algunos textos generados por Rust («Sin título», créditos de imágenes) están solo en español.
- [ ] El celular no recibió el aire ni las animaciones nuevas.
- [ ] La barra de título de macOS no sigue el tema de la app.
- [ ] Canvas de diseño sin tableros para: medios, importación, elección de letras para Holly Tracks y parte del tema claro.

## Distribución y seguridad

- [ ] La búsqueda de actualizaciones falla porque no hay ninguna versión publicada (ver `docs/RELEASE.md` y `docs/SIGNING.md`).
- [ ] Revocar el token de Capo que se compartió por chat y conectar con uno nuevo.

## En pausa

- [ ] Enviar la letra a televisores por Wi-Fi sin instalar apps en ellos (PR #2). El Roku probado no lo permite sin una app.

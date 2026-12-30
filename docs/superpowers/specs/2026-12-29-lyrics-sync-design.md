# Sincronizar letras: Capo, Holly Tracks y HollyShow

Fecha: 2026-12-29. Estado: **aprobado** (2026-12-29); partes instrumentales, anticipación y «una sola gramática», añadidas
ese día a pedido del usuario y confirmadas.

## Estado al 2026-12-29 (plan cerrado)

| App          | Hecho                                                                                                         | Falta                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Capo         | Entrega `sections` y `order` en la API; en producción ([PR #203](https://github.com/mfuentesg/capo/pull/203)) | Corregir letras que traen indicaciones     |
| HollyShow    | Importa las partes y el orden, enlaza por `capoSection`, «Instrumental», adelanto ajustable                   | Ensayo con música                          |
| Holly Tracks | Envía la parte siguiente y el adelanto por canción; no adelanta durante el conteo                             | «Vincular con Capo» y enviar `capoSection` |

Comprobado el 2026-12-29 tras sincronizar: 50 canciones con el orden de Capo, 315 partes, 63 «Instrumental».
No comprobado: el cambio de letra con la música sonando.

## Para qué

Que la letra proyectada cambie en el momento justo mientras suena un track, sin atar las apps entre sí.

Punto de partida (revisión del 2026-12-29, por nombres): de los 48 tracks, 3 se enlazan completos con su letra, 20 a medias,
17 tienen letra pero el track no tiene partes y 8 no coinciden por título. Holly Tracks nunca envía el ID de Capo.

## Decisión

**Capo es el único dueño de las canciones y de sus partes.** Holly Tracks y HollyShow copian de Capo y no escriben en él.

Reglas de dependencia:

1. Cada app funciona sola. Sin Capo, Tracks reproduce y HollyShow proyecta.
2. Los datos se copian al preparar; nada consulta a Capo durante el culto.
3. Lo compartido es el ID de la canción en Capo y los nombres de sus partes.
4. Capo no sabe que las otras dos existen.

No son metas: editar letras fuera de Capo, sincronizar línea por línea, marcar tiempos automáticamente, ni que Tracks
dependa de HollyShow.

## Enfoques considerados

| Enfoque                                    | A favor                                 | En contra                                                                     |
| ------------------------------------------ | --------------------------------------- | ----------------------------------------------------------------------------- |
| Renombrar partes a mano en ambas apps      | Casi sin código                         | Depende del título; se rompe con cada canción nueva                           |
| Pantalla «Sincronizar» en HollyShow        | No toca Tracks                          | HollyShow pasa a ser dueño de un mapa propio y necesita el catálogo de Tracks |
| Enlazar la letra dentro de Tracks          | Se marca oyendo la canción              | Mucho trabajo; duplica letras fuera de Capo                                   |
| **Capo dueño, las otras copian (elegido)** | ID común, una sola definición de partes | Toca las tres apps                                                            |

## El contrato

`GET /api/v1/songs` agrega a cada canción, sin quitar nada de lo que ya envía:

```json
"sections": [
  { "name": "Verso 1", "kind": "verse",  "lyrics": "…" },
  { "name": "Coro",    "kind": "chorus", "lyrics": "…" }
],
"order": ["Intro", "Verso 1", "Coro", "Verso 1", "Coro"]
```

- `name` es único dentro de la canción (`Coro`, `Coro 2`) y es lo que las otras apps guardan.
- `kind`: `intro`, `verse`, `preChorus`, `chorus`, `bridge`, `interlude`, `tag`, `outro`.
- `lyrics` es el texto que se canta: sin acordes, tablaturas ni indicaciones como `//(CORO)//` o `(SOLO PIANO)`.
  Queda **vacío** en una parte instrumental: la parte se entrega igual.
- `flags` (solo si las hay): `attention`, `skip`, `forte`, `piano`, `vamp`, `tag`, `break`. No cambian `order`: lo que suena lo
  decide Tracks.
- `order` es la canción ya desplegada: Capo resuelve repeticiones, `{repeat}`, `{chorus}`, `extend` y casillas (volta).

**Capo es el único que interpreta sus etiquetas y atributos.** Las otras apps siguen `sections` y `order` y no vuelven a
interpretar ChordPro de Capo, para que no existan dos gramáticas que se separen.

## Cambios por app, en este orden

Cada uno es un trabajo aparte, con su propio plan, y sirve sin los siguientes.

### 1. Capo

- Divide la letra en partes y las entrega en la API. Las reglas parten de las que hoy tiene HollyShow en
  `crates/songs/src/chordpro.rs`, con sus casos de prueba.
- Muestra en la canción las partes que detectó, para corregir la letra ahí mismo.

### 2. HollyShow

- Usa `sections` cuando viene; si no, divide la letra como hoy.
- Enlaza por `capoSongId` y por el nombre de parte de Capo; el título y el tipo quedan como respaldo.
- «Siguiente» y «Anterior» dentro de la parte que está sonando ya no detienen el seguimiento. Salir de la parte sí.
- No avanza solo las diapositivas de una parte larga: los compases no dicen dónde va cada línea. Reemplaza lo que se había
  propuesto antes.

- Una parte con `lyrics` vacío tiene su propia diapositiva, que dice «Instrumental»; no se queda la letra anterior.
- La letra entra **antes** que la parte: 1,5 s por defecto, ajustable. HollyShow lo calcula con el compás, el tempo y el
  largo de cada parte, que Tracks ya envía. Costo: la última línea de la parte anterior se va 1,5 s antes.

### 3. Holly Tracks

- Ajuste opcional con la dirección y un token de solo lectura de Capo.
- En cada canción, «Vincular con Capo»: se elige una vez y se guardan el ID y las partes.
- Cada parte del track puede tener su parte de Capo (`capoSection`), elegida de esa lista. El nombre y el tipo del track no
  cambian, así que la voz guía sigue igual.
- El vínculo y las partes viajan con la canción en la nube del equipo; el token se queda en el equipo.
- Envía `capoSongId` (el campo ya existe) y `capoSection` (nuevo y opcional) a HollyShow.
- Envía qué parte viene después (nuevo). Hoy solo avisa de los saltos en cola: con una parte en bucle HollyShow no puede
  saber que se repite y se adelantaría a la siguiente.

## Trabajo manual

- Marcar las partes de los 22 tracks que no tienen, escuchando cada uno.
- Vincular las 48 canciones una vez.
- Corregir en Capo las 7 letras con indicaciones.

## Queda para el plan de cada app

Dónde guarda Capo las partes (calculadas al pedir o al guardar), y las pantallas concretas, que se diseñan en el canvas de
cada app.

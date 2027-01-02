# Presentar sin armar un culto

Fecha: 2027-01-01. Estado: aprobado. Para que una setlist se abra sola, hay que ponerle fecha en Capo.

## Para qué

La pantalla principal gira en torno a un culto planificado, con horas y duraciones. En la iglesia las canciones
ya se eligen en Capo antes del domingo, a veces cambian sobre la hora y puede no haber nadie en el computador.
HollyShow tiene que tomar la setlist, mostrar la letra y dejar que los músicos manden desde lo que ya usan.

**Se logra si:** el domingo se enciende el computador, aparece la setlist del día sin tocar nada, la letra sigue a
Holly Tracks y una canción sin multitrack se avanza desde el celular sin romper lo que viene después.

**No es el objetivo:** editar setlists en HollyShow y devolverlas a Capo, quitar la planificación de cultos, hacer
avanzar la letra por tiempo, ni abrir HollyShow al iniciar el sistema operativo.

## Opciones consideradas

| Opción                                                 | Costo                      | Resultado                                          |
| ------------------------------------------------------ | -------------------------- | -------------------------------------------------- |
| Solo una pantalla sin culto, que se llena al proyectar | Bajo                       | Obliga a armar a mano lo que ya está en Capo       |
| **Pantalla sin culto y setlists desde Capo**           | Medio, en Capo y HollyShow | **Elegida**                                        |
| Capo → Holly Tracks → HollyShow                        | Alto, tres apps            | Vuelta larga para algo que se decide en el momento |

## Qué cambia

### 1. La setlist llega desde Capo

- Capo entrega sus setlists con el mismo token que las canciones y con el mismo alcance:
  `GET /api/v1/playlists` devuelve nombre, fecha y los ids de las canciones en orden. Sin las archivadas.
- HollyShow abre sola la setlist con la **fecha más próxima, de hoy en adelante**. Si hay dos ese día, la
  modificada más tarde. Las que no tienen fecha se pueden elegir a mano, pero no se abren solas.
- Se actualiza al arrancar, cada 60 s y con un botón. Sin internet se usa la última que llegó.
- Si una canción de la setlist no está en la biblioteca, primero se sincronizan las canciones. Si sigue sin
  estar, se avisa y se omite.
- **Cambios en ambos lados:** el orden de Capo manda. Lo que se agregó en HollyShow queda al final. Lo que se
  quitó en HollyShow no vuelve.
- Una actualización **nunca cambia lo que está en pantalla**. Si la canción en pantalla se quitó en Capo, se
  queda hasta que se muestre otra cosa.
- Con HollyShow **Bloqueado** no se actualiza, igual que hoy con las canciones.
- Con un Capo que todavía no entrega setlists, todo sigue como hoy.

### 2. Pantalla «En pantalla hoy»

- Reemplaza al orden del culto como vista normal: nombre y fecha de la setlist, las canciones y «Agregar».
- Sin horas, duraciones, secciones ni la palabra «culto».
- Sin Capo, la lista se llena con lo que se va proyectando.
- «Planificar un culto» abre la vista actual, y desde ella se puede volver.
- Al arrancar, un culto planificado con fecha de hoy gana sobre la setlist de Capo.

### 3. Diapositiva de título

- Cada canción empieza con una diapositiva que dice **solo el título**, con el tema de la canción.
- A mano: al proyectar la canción sale el título y «Siguiente» muestra la primera parte.
- Con multitrack: el título se ve durante las partes sin letra **antes de la primera cantada**. Los interludios y
  finales siguen en blanco. Si la canción parte cantando, va directo a la letra.
- Si para esa parte se eligió a mano «Limpiar», se respeta.

### 4. El seguimiento vuelve solo

- Cuando Holly Tracks empieza una canción y el seguimiento estaba en pausa porque **alguien avanzó o eligió una
  canción a mano**, se reanuda.
- Si en pantalla hay Biblia, Negro, Sin texto o Logo, la pausa se respeta.
- Consecuencia: si alguien deja a propósito otra canción en pantalla mientras Holly Tracks empieza una nueva,
  HollyShow vuelve a la que suena.

### 5. Canciones sin multitrack

Un músico la proyecta y la avanza con el control remoto de HollyShow que trae Holly Tracks en iPhone. Holly Tracks
no cambia.

## Restricciones

- Capo manda sobre las canciones y las setlists; HollyShow solo las lee.
- El diseño en el lienzo se actualiza junto con el código.
- Textos en español e inglés. Actualizar `docs/USER_GUIDE.md` y `docs/ARCHITECTURE.md`.

## Por verificar antes de dar por hecho el caso sin operador

- Que al arrancar se abra el proyector y queden activos el control remoto y el seguimiento.
- Que desde el control remoto del iPhone se pueda llegar a «Tu mirada» con la pantalla en cualquier estado.

## Queda a quien lo construya

Cómo se guarda la setlist traída de Capo, y cómo se genera la diapositiva de título sin descuadrar las posiciones
que hoy se guardan (sesión, correcciones de diapositiva, tiempos ensayados).

## Orden sugerido

1. Diapositiva de título y seguimiento que vuelve solo (solo HollyShow, sirve desde ya).
2. Setlists en la API de Capo.
3. Sincronizar setlists y la pantalla «En pantalla hoy».

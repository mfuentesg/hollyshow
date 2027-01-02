# Guía de usuario de HollyShow

HollyShow proyecta letras, versículos y medios durante el culto, y se controla desde el computador o desde un celular en la misma red.

## 1. Instalación

- **Windows 10/11 (64 bits):** descarga el instalador `.exe` (o `.msi`) desde la página de Releases. Si aparece SmartScreen, pulsa «Más información» > «Ejecutar de todas formas» (mientras la app no esté firmada). El instalador incluye WebView2.
- **macOS 12 o superior:** abre el `.dmg` y arrastra HollyShow a Aplicaciones. Si dice «desarrollador no identificado», haz clic derecho sobre la app > Abrir > Abrir.
- **Linux:** instala el `.deb` (`sudo apt install ./hollyshow_*.deb`) o da permisos al `.AppImage` (`chmod +x`) y ejecútalo.

## 2. Primer inicio

1. Abre HollyShow: se muestra la ventana del operador.
2. Elige el tema (Sistema, Claro u Oscuro; oscuro por defecto) y el idioma (español o inglés) en Ajustes > Apariencia e idioma.
3. Crea o importa canciones y elige las versiones de la Biblia. Vienen instaladas tres de dominio público (Reina-Valera 1909 y 1865, King James); en **Ajustes › Versiones de la Biblia** puedes descargar otras libres, como la Nueva Biblia Viva o la Versión Biblia Libre (necesita internet). La Reina-Valera 1960 y otras con derechos reservados solo se pueden importar desde un archivo con tu licencia.
4. Arma el orden del culto, o parte de una plantilla de culto.

Cada canción empieza con una diapositiva con su título; «Siguiente» muestra la letra.

**La pantalla del operador**

- **Arriba:** las pestañas, la búsqueda, las salidas, el botón **Remoto** y **Bloquear**: evita que alguien edite o cierre HollyShow por accidente durante el culto. Mientras está puesto dice **Bloqueado**, en ámbar, y se proyecta igual que siempre; púlsalo otra vez para quitarlo. El punto verde de «Proyector» dice que la salida está abierta en una pantalla. Si dice «Proyector sin abrir», nadie la ve: púlsalo para abrirla. Si dice «Proyector sin pantalla», falta conectar el proyector o la TV como pantalla aparte (no duplicada): la salida espera y se abre ahí sola. Nunca se abre sobre la pantalla del operador; con una sola pantalla puedes mirarla en **Ajustes > Salidas y monitores > Ver en una ventana**. Si el proyector pierde fotogramas, «Proyector» se pone ámbar y dice cuántos; el detalle está en Ajustes > Salidas y monitores.
- **Izquierda, el orden del culto:** el reloj, a qué hora empieza (pulsa la hora para cambiarla) y a qué hora termina, y cada momento sobre una línea de tiempo. El que está en pantalla muestra cuánto lleva. Pasa el ratón sobre un momento (o llega con Tab) para editarlo, duplicarlo o quitarlo, y arrástralo (o usa Alt+↑ y Alt+↓) para moverlo. Abajo, «Agregar» y «Cultos», donde abres un culto guardado, creas otro desde una plantilla o guardas el actual como plantilla.
- **Centro, lo que se ve:** En pantalla en grande, con Negro, Sin texto y Logo debajo (púlsalos otra vez para volver). A su lado, la diapositiva preparada con Anterior y Siguiente. Si preparas una que no es la siguiente, sobre ella aparece «Mostrar en pantalla». Si no hay nada preparado, ahí ves lo próximo: «Preparar» lo deja listo sin mostrarlo y, con la pantalla vacía, «Siguiente» lo muestra. Debajo están el mensaje al escenario, con su botón Enviar, y «Agregar cronómetro». «Corregir diapositiva» arregla el texto de esa diapositiva solo en este culto; «Editar» abre la canción de la biblioteca.
- **Abajo, la cinta:** la canción completa, sección por sección, en el orden en que se canta. Un clic prepara una diapositiva (azul) y doble clic la muestra en pantalla (rojo). Con el teclado: Tab hasta la diapositiva, Enter para prepararla y Enter otra vez para mostrarla. Si la canción es larga, la cinta se desplaza sola con la diapositiva en pantalla. Encima están el aviso de Holly Tracks, el arreglo, el tema y el botón de atajos de teclado.

**El editor de canciones**

La misma cinta sirve para ordenar la canción. Elige una sección para escribir su letra debajo; a la derecha se ve cómo queda en pantalla.

- **Proyectar:** guarda la canción, la agrega al culto y muestra su primera diapositiva, la del título. Si ya hay algo en pantalla, pregunta antes; «Solo preparar» la deja lista sin mostrarla.
- **Cambiar el orden:** arrastra una sección, usa sus flechas o, con el teclado, Alt+← y Alt+→. Supr la quita del arreglo sin borrar su letra.
- **Repetir o recuperar una sección:** pulsa «+» al final de la cinta. Las que quedaron sin usar aparecen en «Fuera de este arreglo».
- **Arreglos:** son las pestañas sobre la cinta. El lápiz renombra el arreglo abierto y el basurero lo borra.
- **Diapositivas:** una línea en blanco empieza otra.
- **Cambios sin guardar:** si vas a otra canción u otra pantalla, HollyShow pregunta si quieres guardarlos, descartarlos o seguir editando. En Temas pasa lo mismo. También al cerrar la ventana o salir de la app.

**Buscar desde cualquier parte (⌘K o Ctrl+K)**

Escribe una canción y pulsa Enter: se abre en el culto (la agrega si no estaba) o, si estás en Canciones, abre la canción. Con el nombre de un libro («juan», «marco») aparecen sus capítulos; elige uno y verás sus versículos. Enter prepara el pasaje, Ctrl+Enter lo muestra y Alt+Enter lo agrega al culto.

**Biblia**

Está ordenada como Culto: lo que se ve en grande, lo próximo a su derecha y, abajo, el capítulo completo como una cinta de versículos.

- **Buscar:** escribe la referencia en el campo grande, por ejemplo `Jn 3:16-18`. Enter la prepara y Enter otra vez la muestra; Ctrl+Enter la muestra directamente. También puedes elegir el libro y el capítulo debajo, o una referencia reciente.
- **Elegir en la cinta:** un clic elige un versículo y Shift+clic elige varios, sin cambiar nada en pantalla. Doble clic lo muestra.
- **Leer versículo por versículo:** «Mostrar en pantalla» proyecta el primero y deja listo el que sigue. Desde ahí la tecla dice «Siguiente», y también sirven las flechas y la barra espaciadora, como en Culto. Las flechas nunca empiezan una lectura: solo la continúan.
- **Versiones y aspecto:** en el encabezado de la cinta eliges hasta 4 versiones en paralelo, su disposición, y si cada diapositiva lleva un versículo o el pasaje completo.
- **«Agregar al culto»** guarda el pasaje en el orden del culto para después.

**Temas**

Un tema es cómo se ven las diapositivas: su fondo, su letra y sus márgenes. En grande ves el tema abierto, con una letra de canción o un versículo de muestra; abajo están todos los temas, y un clic abre otro. A la derecha se cambia una cosa a la vez: **Fondo** (color, degradado, imagen o animado), **Letra**, **Márgenes** (una línea punteada muestra hasta dónde llega el texto) y **Transición**. Nada cambia en pantalla hasta que pulses «Guardar».

Un fondo **animado** se mueve despacio detrás de la letra: Aurora, Luces, Seda, Niebla, Estrellas, Nebulosa, Agua o Cristales, en tres colores que puedes cambiar. «Oscurecer (%)» lo apaga lo necesario para que la letra se lea.

**Ajustes**

El menú de la izquierda dice cómo está cada sección (si el proyector está abierto, cuántos equipos hay conectados, cuándo se sincronizó Capo), así que muchas veces basta con mirarlo. En ámbar, lo que necesita tu atención.

## 3. Conectar el proyector

1. Conecta el proyector o pantalla por HDMI y configúralo como pantalla extendida (no duplicada) en el sistema.
2. En Ajustes > Salidas, asigna la pantalla a la salida principal; puedes añadir una segunda salida (por ejemplo el stage display para el escenario).
3. Usa «Probar salida» para ver el patrón; «Bloquear» evita ediciones y cierres por accidente durante el culto.
4. Si la salida aparece en la pantalla equivocada, reasígnala en Ajustes > Salidas.

### Pantallas por Wi-Fi (sin cable) — experimental

Una TV, un Chromecast o un Fire Stick con navegador puede mostrar una salida sin HDMI:

1. Activa el control remoto y empareja la TV con el rol **Escenario** (PIN o QR, como en la sección 4).
2. En el navegador de la TV abre `http://<ip-del-computador>:<puerto>/output/<id>`, donde `<id>` es el id de la salida (por ejemplo `main`). La TV dibuja la misma salida que el proyector, con su tema y capas, y recuerda el emparejamiento.
3. Si el Wi-Fi se corta, la pantalla conserva lo último que mostró y se reconecta sola.

Los fondos e imágenes de la biblioteca se sirven por la misma red (`/media/<id>`). Cualquier equipo de la red local que conozca un id puede pedir ese archivo; no hay nada privado en la biblioteca, pero mantén el control remoto apagado en redes que no sean de confianza.

## 4. Emparejar el celular (control remoto) con QR

1. Conecta el computador y el celular a la **misma red Wi-Fi**.
2. En HollyShow pulsa **Remoto**, arriba a la derecha en cualquier pantalla, y enciende **«Permitir el control remoto en este computador»**. Viene apagado: mientras no lo enciendas, HollyShow no abre nada en la red.
3. Elige qué conectar; el código aparece solo al pulsar el botón:
   - **Conectar celular**: controla HollyShow desde la app Holly Tracks. En el celular abre **Conectar** en Holly Tracks, toca **HollyShow** y escanea el código. Da **control total** de lo que se proyecta.
   - **Conectar Holly Tracks**: la letra sigue lo que toca Holly Tracks (ver «Seguir a Holly Tracks»).
   - **Otro rol, con PIN** (en Ajustes > Control remoto): pastor, músico, escenario u operador desde el navegador del celular, sin instalar nada. Elige el rol y escanea el QR con la cámara, o abre la dirección que se muestra y escribe el PIN.

En el rol operador, con el celular acostado los controles quedan a la derecha, siempre a la vista.

El panel **Remoto** muestra también la dirección y el PIN mientras está encendido. El botón muestra el estado: un círculo vacío si está apagado, un punto verde si está encendido, el número de equipos conectados, o ámbar cuando un equipo pide conectarse.

Sobre los códigos:

- Cada PIN y cada QR **sirve una sola vez** (el primer celular que se empareje lo consume, por PIN o por QR) y **caduca a los 2 minutos** (puedes cambiarlo entre 1 y 10 minutos en Ajustes > Control remoto > Opciones avanzadas > «Validez del PIN y del QR»). La pantalla muestra la cuenta atrás y el botón **«Generar nuevo»**; genera un código para cada dispositivo.
- Si un dispositivo falla 5 veces el PIN, queda **bloqueado 5 minutos** (aunque luego acierte). Espera o empareja desde otro celular.
- Puedes expulsar un equipo desde el panel **Remoto** o desde Ajustes > Control remoto, donde están todos los emparejados.

### HTTPS opcional (conexión cifrada)

Por defecto el remoto usa HTTP sin cifrar, adecuado solo para una red Wi-Fi de confianza. En Ajustes > Control remoto > Opciones avanzadas puedes activar **«Usar HTTPS (certificado autofirmado)»**:

- HollyShow genera un certificado propio la primera vez (válido para `hollyshow.local` y las direcciones de tu red) y lo guarda en la carpeta de datos de la aplicación. Si cambian las direcciones del computador (otro Wi-Fi, otra IP), lo regenera solo; en ese caso la huella cambia y el celular volverá a avisar.
- El HTTP normal se redirige a HTTPS por el mismo puerto: los QR y enlaces antiguos siguen funcionando.
- **Aviso único en el celular:** como el certificado lo firma HollyShow y no una autoridad pública, el navegador mostrará la primera vez «La conexión no es privada» (Chrome/Android) o «Esta conexión no es privada» (Safari/iPhone). Es normal. Antes de continuar, compara la **huella SHA-256** que muestra HollyShow (en Ajustes > Control remoto, en Opciones avanzadas y junto al QR con PIN) con la del certificado en el navegador (candado o «Ver certificado»); si coinciden, pulsa «Configuración avanzada» > «Continuar» (Chrome) o «Mostrar detalles» > «visitar este sitio web» (Safari). No volverá a preguntar mientras el certificado no cambie.
- **Por qué conviene:** los navegadores solo permiten ciertas funciones en «contextos seguros» (HTTPS). Con HTTPS el celular puede **mantener la pantalla encendida** mientras sigues el culto (Wake Lock) e **instalar el remoto como aplicación (PWA)** en la pantalla de inicio. Con HTTP esas funciones no están disponibles. Además, el PIN, el token de sesión y el contenido ya no viajan en claro por el Wi-Fi.
- Si el aviso se repite cada vez, borra el sitio guardado del navegador o vuelve a aceptar el certificado tras comprobar la huella.

## 5. Informe de uso (CCLI) y enlaces externos

- **Informe CCLI:** en Ajustes > Biblioteca e informes elige el rango de fechas y pulsa «Generar informe». Cada canción se cuenta una vez por sesión de presentación (no al cambiar de diapositiva ni al volver a ella en 30 minutos). Puedes copiar o descargar el CSV con título, autor, número CCLI, veces y última vez. El registro de uso sobrevive a los reinicios de la app.
- **Enlaces externos** (notas de versión, créditos de imágenes, licencias): se abren en el navegador del sistema, nunca dentro de la app, y solo si son `https://`.

## 6. Sincronizar con Capo

Si usas Capo para mantener tu repertorio, HollyShow puede traer esas canciones a la biblioteca local para buscarlas, ponerlas en listas y usarlas sin internet durante el culto.

1. **Crea un token en Capo:** entra a Capo, abre Configuración, elige la pestaña «API» (Tokens de API), escribe un nombre y pulsa «Crear token». Cópialo en el momento: solo se muestra una vez.
2. **Conecta HollyShow:** abre Ajustes > Capo, escribe la **URL de Capo** (por ejemplo `https://capo.example.com`) y pega el **Token de acceso**; pulsa «Conectar». Al terminar verás cuántas canciones llegaron o se actualizaron, y cuáles no se pudieron importar.
3. **Sincronizar:** en **Canciones**, arriba de la lista, pulsa «Sincronizar» cuando quieras traer canciones nuevas o letras corregidas. Ahí mismo verás cuándo fue la última vez, qué cambió y, en «… por revisar», qué canciones conviene corregir en Capo. Si la canción abierta cambió, se actualiza sola; si tiene cambios sin guardar, se conservan y se avisa. HollyShow también sincroniza solo, en segundo plano, cada vez que arranca.
4. **Desconectar:** borra la URL y el token de este equipo. Las canciones ya importadas se conservan.

**Qué se sincroniza**

- Las canciones **publicadas** que el dueño del token puede ver en Capo: las suyas y las de sus equipos. Las canciones en borrador o archivadas se omiten.
- Cada canción llega con su letra y acordes y con la etiqueta `capo`.
- Si tu Capo entrega las canciones ya divididas en partes, se usan tal cual, con sus nombres y en el orden en que se cantan. Una parte instrumental (sin letra) tiene su propia diapositiva en blanco, solo con el fondo.
- Si no, HollyShow lee las secciones como en Capo:

| En Capo                                      | En HollyShow                                                  |
| -------------------------------------------- | ------------------------------------------------------------- |
| `soi`, `soo`, `sopc`                         | Intro, Final, Pre-coro                                        |
| `{soc: Coro, 3}`                             | La sección se repite 3 veces (máximo 16)                      |
| `label: X` en una sección                    | Nombre que se muestra                                         |
| `transpose: N`                               | Transpone los acordes de esa sección                          |
| `{repeat: Coro, 2}`                          | Vuelve a tocar la sección, aunque esté definida más abajo     |
| `start_of_extend: Intro`                     | Sección nueva: la base seguida de lo añadido                  |
| `inline` en intro, final o interludio        | Se guardan solo los acordes; las indicaciones no se proyectan |
| `sovt: 1st time`, `2nd time`                 | Cada pasada muestra sus propias líneas                        |
| `sbox`                                       | Se conserva el texto sin separar la sección                   |
| `forte`, `piano`, `skip` y demás indicadores | No se muestran                                                |

- Si una canción repite una sección que no existe, se importa igual y aparece en «Avisos».
- Tras una actualización que cambie esta lectura, la siguiente sincronización vuelve a traer todas las canciones.
- **Capo manda:** si editas en HollyShow una canción que vino de Capo, la próxima vez que cambie en Capo se sobrescribirá. Haz tus cambios en Capo para que no se pierdan.
- **Nunca se borra nada** en HollyShow: si archivas o eliminas una canción en Capo, o sales de un equipo, la copia local se queda (solo deja de actualizarse).

**Limitaciones**

- La sincronización de cada arranque solo trae lo que cambió. No detecta borrados, salidas de un equipo ni cambios solo de etiquetas hechos en Capo; editar la canción en Capo o desconectar y volver a conectar (sincronización completa) lo actualiza.
- El token se guarda en este equipo, en la base de datos local, **en texto plano** (no se usa el llavero del sistema). No se incluye en la exportación ni en la importación de la biblioteca, pero **sí queda dentro de las copias de seguridad automáticas** (diarias y horarias, carpeta `backups` del directorio de datos de HollyShow), porque son copias completas de la base de datos: trátalas como datos sensibles. Protege el equipo y revoca el token en Capo si se pierde.
- Por seguridad, la URL debe ser `https://` (se admite `http://` solo para `localhost` o una red privada), sin usuario ni contraseña en la dirección, y no se siguen redirecciones.
- **Bloqueado:** mientras HollyShow está bloqueado no se puede sincronizar (aparece un aviso); pulsa «Bloqueado» para quitarlo y vuelve a intentarlo.
- Si ves «El token no es válido o fue revocado», crea un token nuevo en Capo y vuelve a conectar; tus canciones locales no se tocan.

- Si corriges en HollyShow una canción de Capo, al sincronizar se conserva tu versión hasta que cambie en Capo. El tema elegido y el número CCLI se conservan siempre.
- Las canciones que Capo ya no envía (borradas o fuera del alcance del token) se listan al sincronizar; no se borran solas.

## 7. Avisos del firewall

- **Windows:** al primer inicio aparece «Windows Defender Firewall ha bloqueado algunas características». Marca **Redes privadas** y pulsa «Permitir acceso». Si la red de la iglesia está como «Pública», cámbiala a «Privada» o crea la regla en Seguridad de Windows > Firewall.
- **macOS:** aparece «¿Quieres que la aplicación HollyShow acepte conexiones de red entrantes?». Pulsa **Permitir**. Si lo negaste, ve a Ajustes del Sistema > Red > Firewall > Opciones y permite HollyShow.
- **Linux:** si usas `ufw`, permite el puerto que muestra Ajustes > Control remoto > Opciones avanzadas > «Dirección y puerto» (`sudo ufw allow <puerto>/tcp`).

## 8. Solución de problemas

**El celular no abre la página o se desconecta**

- Verifica que ambos estén en la misma red y subred; abre Ajustes > Control remoto > Opciones avanzadas para ver la dirección y puerto que usa la app.
- **Aislamiento de clientes («Client/AP isolation»):** muchos Wi-Fi de iglesias aíslan los dispositivos entre sí para que no se vean. Síntomas: el celular tiene internet pero no alcanza al computador. Soluciones: desactiva el aislamiento en el router/AP o usa una red/VLAN para producción; conecta el computador por cable al mismo router; o crea un router propio dedicado al audiovisual (lo más fiable); o comparte datos móviles desde el celular del operador al computador como último recurso.
- Redes de invitados y de empresa suelen bloquear la comunicación entre dispositivos; usa una red privada.
- Las VPN activas en el computador o el celular pueden desviar el tráfico: desactívalas.
- Si cambió la IP del computador, vuelve a escanear el QR.
- «PIN incorrecto, caducado o ya usado»: cada código sirve una sola vez y dura pocos minutos; pulsa «Generar nuevo» en HollyShow.
- «Bloqueado 5 minutos»: ese celular falló el PIN 5 veces; espera o usa otro dispositivo.

**La salida se ve en la pantalla equivocada o con otra resolución:** revisa Ajustes > Salidas y la configuración de pantallas del sistema (extendida, no duplicada).

**No hay sonido o video:** revisa los códecs soportados por el sistema y que el archivo sea accesible; usa formatos comunes (MP4/H.264, MP3, WebM).

**Reportar un problema:** abre un issue en GitHub con la versión de HollyShow (Ajustes > Actualizaciones), tu sistema operativo y los pasos para repetirlo.

## Seguir a Holly Tracks

HollyShow puede mover la letra sola cuando Holly Tracks cambia de canción o de sección.

1. Pulsa **Remoto**, arriba a la derecha, enciende el control remoto si está apagado y pulsa **Conectar Holly Tracks**.
2. En Holly Tracks, en el iPad o Mac que reproduce, abre **Conectar**, toca **Enviar a HollyShow** y escanea el código.
3. Pulsa «Seguir la música». La franja sobre la cinta dice qué suena, si la letra lo sigue y, si no, por qué. La franja solo aparece cuando Holly Tracks está conectado o el seguimiento ya está activado.
4. Las canciones con el mismo título se reconocen solas y se agregan al culto al sonar. Si no encuentra la letra, pulsa «Elegir letra», revisa qué muestra cada parte y pulsa «Guardar».

- Si avanzas o retrocedes fuera de la parte que suena, o usas Negro, Sin texto, Logo o la Biblia, el seguimiento queda **en pausa** hasta que pulses «Retomar» o la tecla **R**, o hasta que empiece la siguiente canción. Si solo tapaste la pantalla (Negro, Sin texto o Logo), al quitarlo se retoma solo.
- Si se corta la conexión, la pantalla se queda como estaba.
- Si la parte que suena tiene varias diapositivas, avanza a mano con «Siguiente» y «Anterior»: dentro de esa parte el seguimiento no se pausa; salir de ella sí lo pausa. Al pulsar «Retomar» dentro de la parte, la diapositiva se queda donde está.
- Durante la intro, antes de que se empiece a cantar, se ve el título de la canción. Los interludios y finales quedan en blanco (salvo que hayas elegido otra cosa para esa parte), y una canción que parte cantando va directo a la letra.
- Al empezar una canción desde el principio, la pantalla vuelve a su primera diapositiva. Si el seguimiento estaba en pausa porque alguien avanzó o eligió una canción a mano (por ejemplo, una sin multitrack), se reanuda solo. Sigue en pausa si lo pausaste con «Pausar», o si en pantalla hay Biblia, Negro, Sin texto o Logo.
- Si una parte ocupa varias diapositivas, cada una dura según cuánta letra tiene. Con «Marcar tiempos» en un ensayo mandan los momentos que marques.
- La letra de la parte siguiente puede entrar un poco antes que la música: 0,5 s por defecto, y lo ajustas en Ajustes > Holly Tracks, en «Adelantar la letra» (de «No» a 3 s). Una canción puede traer su propio adelanto desde Holly Tracks, que manda sobre ese ajuste, y en una parte muy corta nunca se adelanta más de la mitad. Solo funciona si Holly Tracks avisa qué parte viene; si no, la letra cambia al empezar la parte.
- Si Holly Tracks dice de qué parte de Capo se trata, se usa esa parte. Lo que tú hayas cambiado a mano (por ejemplo, «Mantener la diapositiva» o «Limpiar») se respeta.
- Antes de tocar, Ajustes > Holly Tracks lista en «Canciones por corregir» las de la biblioteca de Holly Tracks que no están en HollyShow o que tienen partes cantadas sin letra. Aparece con Holly Tracks conectado y actualizado.
- Si la letra, el tipo o el nombre de una parte cambian (por ejemplo, al sincronizar con Capo), HollyShow vuelve a vincular las partes solo, sigue funcionando y la franja pide revisarlo: cuando tengas tiempo, pulsa «Revisar letra» y luego «Guardar». Las partes que elegiste a mano se mantienen mientras existan.
- Solo se escucha a un Holly Tracks a la vez.
- Holly Tracks no puede conectarse si el remoto usa HTTPS.
- En Windows, la primera vez que enciendas el control remoto, permite HollyShow en el aviso del Firewall (redes privadas).

## Running the service from a phone

1. In HollyShow, press **Remote** (top right), turn remote control on and press **Connect phone**. The code gives that phone full control of what is projected.
2. In Holly Tracks on the phone, open **Connect**, tap **HollyShow** and scan the code.

A phone can also find this computer on the network without a code. When it asks to connect,
HollyShow shows a card in the corner (or in the Remote panel, if it is open) with the name of the phone and a four-digit number.
Press **Allow** only if the phone shows the same number: it then has full control of what is
projected. The request disappears after a minute, and nothing is asked while HTTPS is on
(use the QR code then).

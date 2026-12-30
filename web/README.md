# esp-fpv · USB video and radio

**Work in progress** · [English](#english) · [Español](#español) · [Tests / Pruebas](#tests--pruebas)

> [!WARNING]
> **USE AT YOUR OWN RISK.** Bench use only, provided without warranty. Do not fly with this video or control. Secure the drone, remove the propellers and use one transmitter at a time. You are responsible for your equipment, nearby people and local radio rules.
>
> **USALO BAJO TU PROPIO RIESGO.** Solo para banco, sin garantía. No vueles con este video ni con este control. Sujetá el dron, sacá las hélices y usá un solo transmisor a la vez. Sos responsable del equipo, de las personas a tu alrededor y de cumplir las normas locales de radio.

## English

### Open the viewer

Run `node web/server.mjs` from the repository root with Node.js 20 or newer. Open [esp-fpv in English](http://127.0.0.1:8785/?lang=en) in desktop Chrome or Edge. On macOS, `web/Abrir.command` starts the viewer. If macOS blocks it, run the same Node.js command in Terminal. With the portable ZIP, extract the files together and open `index.html`. Keep `capturadora.html` beside it.

Choose **Try without a board** for a [test card with channels](http://127.0.0.1:8785/?lang=en&demo=channels) or **Open .stream** to play a file up to 64 MiB on a simulated clock. Stop playback to use a board. **EN** or **ES** changes language.

### Standalone C5 display

Open [C5 display](http://127.0.0.1:8785/?display=c5&lang=en), select **Connect USB** and choose the Waveshare. Choose **Control** for setup, **Video** for a 4:3 preview on both screens, or **Files** to download finished AVI clips. Files pauses video and reads the card without writing. Return to Control or tap BOOT to leave Files. With no signal, try **Test picture · 12 s** in Video. Older LCD firmware supports Control only.

Choose a channel with the arrows, the list or a cell during a scan. Manual tuning pauses automatic scanning. **Save for next startup** stores the current settings on the card. For manual tuning hold BOOT without a signal. Tap for the next channel, double tap for the next band and hold to confirm. With video, double tap and hold on **Channel** to enter manual tuning. The full guide is in `video/firmware/lcd/README.md` in the source tree.

If you see short horizontal lines, open **Picture diagnostics** in Control or Video. It shows the LCD frame rate, missing and repaired rows, capture overruns and SPI transfer errors. The browser keeps the ten most recent complete intervals in memory, about 12 seconds. Changing source, channel or picture settings starts a fresh window. If the signal ends, the last measurement is labeled. **Save report** downloads numeric data and settings as JSON, without video or audio. Disconnecting clears the window.

A high repair count means the display reconstructed missing rows. SPI errors concern transfers from the board to the LCD. Neither counter measures how a phone camera sees the LCD. The test picture exercises only part of this path. For the filter check, use a live source in Control, 4:3 and Color.

### Watch video

- **ESP32-C5** works with the USB video firmware in `video/firmware`. Attach the 5.8 GHz antenna before powering the board. Click **Connect via USB** and choose its native USB port. Close any other serial monitor first.
- **USB capture card** opens the camera page. Click **List cameras**, grant camera permission, pick the card and click **Show video**. The browser may briefly start the default camera while listing devices. Tune the external receiver directly. The viewer does not request the microphone.
- **Android** has a WebUSB video path in development. Use an OTG data cable and a browser with access to the C5 data interface.

**Find my drone** scans the 48 channels. Compare the result with the transmitter. If the picture belongs to a different channel, press **Try next** or **Search again**. Tap the channel name for manual tuning, favorites and the last scan. The bars and tone indicate signal level. Stop recording before changing channels or size.

| View from usbvideo23 onward | NTSC | PAL preview | Use |
| --- | --- | --- | --- |
| **Fast** | 160 × 240 | 160 × 288 | Motion, two fields per picture |
| **Detail** | 240 × 240 | 240 × 288 | Finer text, three fields |
| **Sharp** | 320 × 240 | 320 × 288 | Widest image, three fields |

In **Controls**, use the three buttons by the channel. On usbvideo23 and later, computers start at **Sharp** and phones at **Automatic**. Versions 14–22 start at **Fast**. A confirmed choice takes priority. If USB drops rows for two seconds, the viewer temporarily steps down one size and shows **Reduced**. It keeps your saved preference and locks size while recording. **Automatic** returns the choice to the board. Earlier receivers can send 160 × 120 or 240 × 180 NTSC, and 160 × 144 or 240 × 216 PAL.

**Image → Signal color** uses NTSC 4-bit video with a stable color burst. From usbvideo23 onward, all three widths accept color. A fresh color packet changes the size hint to **Color signal**. Without fresh color the viewer shows **Luma only**. Earlier receivers may provide color only in Fast. Use **Smooth** to reduce noise. Tap the picture to hide controls and press Escape to restore them.

### Whole signal lines

On a computer running the viewer, first get a picture in the normal row mode. Use **Image → USB video** with usbvideo30 or later. **16-step phase** sends more lines. **32-step phase** gives finer gray levels. **I/Q** takes over a second to refresh a still scene. The receiver sends whole samples in that mode. The browser uses a pair out of every five samples to preview their phase. NTSC can carry color. PAL is grayscale.

The 640 × 480 NTSC or 640 × 576 PAL display grid combines two fields. L/s counts decoded lines, including repeat visits and excluding interpolated rows. See **Settings** for coverage in 100 ms and skipped lines. A still image can contain rows of different ages. The viewer does not measure camera delay.

Select **Rows** to return. The viewer starts each connection in rows and requests them again if the decoder fails. If the receiver cannot confirm a switch, reconnect it. The choice is unavailable while recording or controlling the aircraft, and on phones pending a hardware test. Use **Open .stream** to inspect a saved signal locally. [Packet layout](../docs/usb-video.md#whole-signal-lines)

### Capture

**Photo** and **Record** save locally without audio. Stop before closing the tab. Recording stops at five minutes or about 64 MiB. C5 captures use brightness data. USB cards retain their native color. Display filters and detection boxes stay out of the files.

### Control or monitor

Open [Controls](http://127.0.0.1:8785/?mode=controls&lang=en) to see the video above the sticks. Without a board, the sticks are a local preview. Connect only the C5 the first time. Select its USB port, then plug in the C3. Chrome can show the same name for both. Once you see live video, choose **Radio → Open Controls with video** and select the radio port.

The six readings move to the right when they fit beside the picture. The stick values are your inputs. **Throttle** in the readings is the last command acknowledged by the radio board over USB. **Mode** comes from the aircraft. A dash means there is no current report. Dimmed measurements include their age and disappear after 12 seconds. The traces start at 5 seconds and grow to one minute, leaving gaps for missing samples. On a wide display the mode moves to the top. Its space in the column shows video strength from the C5. If the C5 stops reporting strength, the gauge clears even when pictures continue over USB. Open the chart button for the history and CSV export.

The instruments show measured roll, pitch and relative heading. Heading is relative to the aircraft's reference. The link percentage comes from the drone. The separate reply counter measures responses over two seconds at 250 Hz with telemetry every 16 slots. Battery shows volts per cell and a percentage only if received. Current is in amperes with watts underneath. Video FPS counts whole pictures. USB kB/s measures incoming bytes. Row gaps count skipped and expired rows reported in the latest firmware interval, when available. An empty scale means there is no report.

| Board | Role | Evidence |
| --- | --- | --- |
| ESP32-C6, native USB | Listen to remote channels | Experimental with radio sticks at rest. Telemetry preview |
| ESP32-C3, native USB | Bench control | Experimental. The BETAFPV Air75 responded to arming, throttle and disarming over `DRIVE65` on the bench. `BENCH65` used a simulated board and drone. |
| ESP8266EX, 4 MiB, 160 MHz, CH340 | Bench control | Simulated board and drone |

1. A new board offers **Link**. Enter your own ExpressLRS binding phrase. For ESP8266 hold **FLASH** while saving. The board retains a profile in flash. **Profile saved** alone does not indicate a live link.
2. For the C6, use your remote and watch the four switches, two sticks and channel values. The C6 only receives.
3. For bench control, use one transmitter at a time. Remove the propellers, secure the drone and switch off its remote. Leave the battery disconnected until prompted. Point a fan at the drone and keep its video antenna attached. Set up and check the [Betaflight failsafe](https://betaflight.com/docs/wiki/guides/current/Failsafe).
4. Confirm the bench conditions and press **Start disarmed**. Wait for the drone’s reply. Older firmware needs a second confirmation for a disarmed session.
5. Only a C3 with DRIVE65 in **Controls** accepts arming requests. The page limits throttle to 20%. Other software can request more. Press **ARM** or **R** and wait for the drone to report **ARMED**. Press it again to disarm.
6. **Throttle stays where you leave it.** Space centers the sticks and lowers throttle without disarming. Motors can keep spinning at minimum throttle. DRIVE65 has no fixed time limit. Leaving the tab or losing focus interrupts control.
7. Disarm and wait for confirmation. Press **Stop** or Esc, wait for the motors to stop and disconnect the battery. Unplugging the board sends no disarm command. On signal loss the drone follows its failsafe settings.

Select a mode directly or press **M**. The highlight is the request. The label below it is the latest mode from the drone. A C3 answering `MODES 3` offers Angle, Horizon and Air. The drone may report Air as `AIR` or `ACRO`. A mode change resets both sticks while disarmed. Once armed it preserves the throttle. Changing modes never arms the drone. **L&R** is reserved. A two-mode board accepts an arm request only in Angle.

If a C3 advertises `AUXES 6`, **AUX 3–8** appears beside the modes. On a narrow screen tap **AUX** below the readings. Before starting, use **Edit** to label each switch and pick two or three positions. Check the channel assignments in Betaflight. A label only names a switch in this browser. It cannot assign a function on the drone.

During a session **L**, **M** and **H** request low, middle and high. The illuminated position shows the request. There is no per-switch reply. **All low** lowers the six auxiliary switches together. It leaves ARM and the flight mode unchanged. Use **Stop** to end control. Only labels and position counts are saved. Every new session begins with all six low.

A lost window focus ends control. The video stays visible if the C5 is still sending. The viewer can prepare the same authorized C3 when focus returns. Check the bench conditions again before choosing **Start again**. **Copy diagnostics** exports the last five session ends in this browser, including the reason, duration, longest control check gap, last command acknowledgement, mode and video state. It omits the port, binding phrase and keystrokes.

Choose **Telemetry** to see the running graphs next to the image. Once disconnected, use **Save CSV** or **Review**. **Open CSV** reads a saved session offline.

### Read the indicators

- **fps** on the live C5 view counts complete pictures received each second. Every brightness row must pass its checksum under the same picture number. Repeated rows and optional color packets add nothing. This counter measures reception. The browser can display fewer pictures.
- **≈** in settings divides rows received over USB or drawn by the viewer by picture height. The display can keep refreshing at 0 full fps. In an 8 s Air75 recording on R3 with usbvideo14 the C5 received 29.3 row equivalents per second, with 94.5 of 120 rows per picture at the median. Camera-to-screen delay is unknown.
- **Partial** means fewer than half the rows refreshed in 350 ms. It clears at 65% coverage. **Paused** means 400 ms without a brightness row. Try **Fast**, check the cable and confirm the transmitter channel.
- **Image → Detect objects** runs locally with a confidence slider. Build the detector once for the source viewer using the commands below. The portable files include it. [Try the example](http://127.0.0.1:8785/?lang=en&demo=objects).

## Español

**En desarrollo.** Video y radio por USB para pruebas de banco.

### Abrir el visor

Ejecutá `node web/server.mjs` desde la raíz del repositorio con Node.js 20 o posterior. Abrí [esp-fpv en español](http://127.0.0.1:8785/?lang=es) en Chrome o Edge de escritorio. En macOS, `web/Abrir.command` inicia el visor. Si macOS no lo abre, usá el mismo comando de Node.js en Terminal. Si usás el ZIP portátil, extraé todos los archivos juntos y abrí `index.html`. Conservá `capturadora.html` a su lado.

Elegí **Probar sin placa** para ver la [carta de ajuste con canales](http://127.0.0.1:8785/?lang=es&demo=channels) o **Abrir .stream** para reproducir un archivo de hasta 64 MiB con reloj simulado. Detené la reproducción para usar una placa. **EN** o **ES** cambia el idioma.

### Pantalla C5 autónoma

Abrí [Pantalla C5](http://127.0.0.1:8785/?display=c5&lang=es), pulsá **Conectar por USB** y elegí la Waveshare. Elegí **Control** para configurarla, **Video** para ver la imagen en 4:3 en las dos pantallas o **Archivos** para descargar los AVI terminados. Archivos pausa el video y lee la tarjeta sin escribir. Volvé a Control o tocá BOOT para salir de Archivos. Sin señal podés usar **Probar imagen · 12 s** en Video. El firmware anterior de la pantalla solo admite Control.

Usá las flechas, elegí de la lista o tocá una casilla mientras busca. Elegir un canal pausa la búsqueda automática. **Guardar para el arranque** conserva los ajustes en la tarjeta. Sin señal, mantené BOOT para entrar en Manual. Un toque cambia el canal, dos cambian la banda y mantener fija la selección. Si ya tenés imagen, tocá dos veces y mantené en **Canal** para entrar en Manual. La guía completa está en `video/firmware/lcd/README.md` en el código fuente.

Si ves rayitas horizontales, abrí **Diagnóstico de imagen** en Control o Video. Muestra los fps de la pantalla, las filas faltantes y reconstruidas, los desbordes de captura y los errores de transferencia SPI. El navegador conserva en memoria los diez últimos intervalos completos, unos 12 segundos. Cambiar de fuente, canal o ajuste de imagen inicia una medición nueva. Si se corta la señal, aparece **Última medición**. **Guardar informe** descarga datos numéricos y ajustes en JSON, sin imagen ni sonido. Al desconectar la placa se vacía el historial.

Las filas reconstruidas indican que la C5 completó huecos de la imagen. Los errores SPI se producen al enviar datos a la pantalla. Estos contadores no miden las franjas que puede introducir la cámara de un celular. La carta de prueba solo verifica una parte del circuito. Para evaluar el filtro usá video real en Control, 4:3 y Color.

### Ver video

- **ESP32-C5** usa el firmware de video USB de `video/firmware`. Colocá la antena de 5,8 GHz antes de alimentar la placa. Tocá **Conectar por USB** y elegí su puerto USB nativo. Cerrá antes otros monitores serie.
- **Capturadora USB** abre la página de cámaras. Tocá **Mostrar cámaras**, permití el acceso, elegí la capturadora y tocá **Ver video**. El navegador puede encender brevemente la cámara predeterminada mientras arma la lista. Sintonizá en el receptor externo. El visor no pide acceso al micrófono.
- **Android** tiene una opción de video WebUSB en desarrollo. Usá un cable OTG de datos y un navegador con acceso a la interfaz de datos de la C5.

**Buscar mi dron** recorre 48 canales. Compará el resultado con el transmisor. Si aparece otra imagen, tocá **Probar otro** o **Buscar de nuevo**. Tocá el nombre del canal para sintonizar a mano, ver favoritos y revisar el último barrido. Las barras y el tono indican el nivel de señal. Detené la grabación antes de cambiar de canal o tamaño.

| Vista desde usbvideo23 | NTSC | Vista previa PAL | Uso |
| --- | --- | --- | --- |
| **Rápido** | 160 × 240 | 160 × 288 | Movimiento, dos campos por imagen |
| **Detalle** | 240 × 240 | 240 × 288 | Texto fino, tres campos |
| **Nítido** | 320 × 240 | 320 × 288 | Mayor ancho, tres campos |

En **Controles** elegí el ancho junto al canal. Desde usbvideo23 las computadoras arrancan en **Nítido** y los teléfonos en **Automático**. Las versiones 14 a 22 arrancan en **Rápido**. Una elección confirmada tiene prioridad. Si el USB pierde filas durante dos segundos, el visor baja un tamaño y muestra **Ajustado**. Conserva tu preferencia y mantiene el tamaño fijo mientras grabás. **Automático** deja que la placa elija. Los receptores anteriores pueden entregar 160 × 120 o 240 × 180 en NTSC y 160 × 144 o 240 × 216 en PAL.

**Imagen → Color de la señal** usa NTSC a 4 bits con una referencia estable de color. Desde usbvideo23 los tres anchos admiten color. El indicador cambia a **Color recibido** cuando llega información reciente de color y a **Solo brillo** cuando vence. Algunos receptores anteriores solo dan color en Rápido. Usá **Suavizar** para reducir el ruido. Tocá la imagen para ocultar los controles y presioná Escape para mostrarlos.

### Líneas completas de la señal

En una computadora, primero conseguí imagen con las filas normales. Abrí **Imagen → Video por USB** con usbvideo30 o posterior. **Fase 16** envía más líneas. **Fase 32** distingue mejor los grises. **I/Q** tarda más de un segundo en renovar una escena quieta. En ese modo la placa manda todas las muestras. El navegador usa un par de cada cinco para mostrar la fase. NTSC admite color. PAL se ve en gris.

La cuadrícula de 640 × 480 en NTSC o 640 × 576 en PAL combina dos campos. L/s cuenta las líneas decodificadas, incluidas las repeticiones, y excluye las filas interpoladas. En **Ajustes** podés consultar cuántas filas se renovaron en 100 ms y cuántas se omitieron. La imagen puede mezclar instantes distintos. El visor no mide la demora de la cámara.

Para volver elegí **Filas de la C5**. Cada conexión empieza en filas y el visor vuelve a pedirlas si falla el decodificador. Si la placa no confirma el cambio, reconectala. El selector se bloquea al grabar o usar el mando. En teléfonos queda pendiente la prueba física. **Abrir .stream** permite analizar una señal guardada en tu equipo. [Formato de los paquetes](../docs/usb-video.md#líneas-completas-de-la-señal)

### Captura

**Foto** y **Grabar** guardan archivos locales sin audio. Detené la grabación antes de cerrar la pestaña. Se detiene a los cinco minutos o cerca de 64 MiB. Las capturas de la C5 usan el brillo. Las capturadoras conservan el color original. Los filtros y los recuadros de detección quedan fuera de los archivos.

### Controlar o monitorear

Abrí [Controles](http://127.0.0.1:8785/?mode=controls&lang=es) para ver el video arriba de los mandos. Sin placa, los sticks funcionan como simulación local. La primera vez conectá solo la C5. Elegí su puerto USB y después enchufá la C3. Chrome puede mostrar el mismo nombre para ambas. Con imagen en vivo, elegí **Radio → Abrir Controles con video** y seleccioná el puerto de la radio.

Las seis lecturas pasan a la derecha cuando entran al lado de la imagen. Los valores debajo de los mandos son tus entradas. **Gas** en la telemetría muestra la última orden que confirmó la placa por USB. **Modo** viene del dron. Un guion indica que falta la lectura. Los valores en gris muestran hace cuánto se midieron y desaparecen a los 12 segundos. Los gráficos empiezan con 5 segundos y llegan a un minuto. Si faltan muestras, la línea se interrumpe. En pantalla ancha, el modo pasa a la cabecera y deja su lugar a la señal de video de la C5. Si la C5 deja de informar la intensidad, el instrumento se apaga aunque sigan llegando imágenes por USB. El botón del gráfico abre el historial y la exportación CSV.

Los instrumentos muestran alabeo, cabeceo y rumbo relativo a la referencia del dron. El dron informa el porcentaje de enlace. El contador de respuestas usa intervalos de dos segundos a 250 Hz con telemetría cada 16 turnos. La batería indica voltios por celda y solo muestra el porcentaje si llega ese dato. La corriente se lee en amperios y debajo figura la potencia en vatios. Los FPS cuentan imágenes completas. Los kB/s miden los bytes que llegan por USB. Si el firmware lo informa, también aparecen las filas omitidas y vencidas en el último intervalo. Una escala vacía indica que falta el dato.

| Placa | Función | Pruebas |
| --- | --- | --- |
| ESP32-C6, USB nativo | Escuchar el mando | Experimental con la radio en reposo. Telemetría en vista previa |
| ESP32-C3, USB nativo | Control en banco | Experimental. El BETAFPV Air75 respondió al armado, al gas y al desarmado con `DRIVE65` en banco. Se probó `BENCH65` con placa y dron simulados. |
| ESP8266EX, 4 MiB, 160 MHz, CH340 | Control en banco | Placa y dron simulados |

1. Una placa nueva ofrece **Enlazar**. Escribí la frase de enlace ExpressLRS de tu equipo. En la ESP8266 mantené pulsado **FLASH** al guardar. La placa conserva el perfil en la memoria flash. **Perfil guardado** por sí solo no confirma una conexión.
2. Con la C6 usá el mando y mirá las cuatro llaves, los dos sticks y los canales. La C6 solo recibe.
3. Para controlar en banco, usá un solo transmisor a la vez. Sacá las hélices, sujetá el dron y apagá su control remoto. Dejá la batería desconectada hasta que la pantalla te la pida. Apuntá un ventilador al dron y dejá la antena de video conectada. Configurá y comprobá el [failsafe de Betaflight](https://betaflight.com/docs/wiki/guides/current/Failsafe).
4. Confirmá las condiciones del banco y tocá **Iniciar desarmado**. Esperá la respuesta del dron. El firmware anterior requiere otra confirmación para la sesión desarmada.
5. Solo una C3 con DRIVE65 en **Controles** admite pedidos de armado. La página limita el gas al 20 %. Otro programa puede pedir más. Tocá **ARM** o **R** y esperá que el dron informe **ARMADO**. Volvé a pulsar **ARM** o **R** para desarmar.
6. **El gas queda donde lo soltás.** Espacio centra los sticks y baja el gas sin desarmar. Los motores pueden seguir girando con el gas al mínimo. DRIVE65 no tiene un plazo fijo. Cambiar de pestaña o perder el foco interrumpe el control.
7. Desarmá y esperá la confirmación. Pulsá **Detener** o Esc, esperá a que paren los motores y desconectá la batería. Desenchufar la placa no envía la orden de desarmar. Al perder señal, el dron sigue su configuración de failsafe.

Elegí un modo o presioná **M**. El botón iluminado muestra el pedido y la línea inferior muestra el último informe del dron. Una C3 que responde `MODES 3` admite Ángulo, Horizonte y Air. El dron puede informar Air como `AIR` o `ACRO`. Al cambiar de modo con el dron desarmado, ambos sticks vuelven a reposo. Una vez armado, el gas conserva su valor. Cambiar de modo nunca arma el dron. **L&R** queda reservado. Con dos modos, la placa solo permite pedir el armado en Ángulo.

Si la C3 responde `AUXES 6`, aparece **AUX 3–8** junto a los modos. En una pantalla angosta tocá **AUX** debajo de las lecturas. Antes de iniciar, usá **Editar** para ponerle nombre a cada llave y elegir dos o tres posiciones. Revisá las asignaciones en Betaflight. El nombre identifica la llave en este navegador y la función se configura en el dron.

Durante la sesión **B**, **M** y **A** piden baja, media y alta. Se ilumina la posición pedida. El dron no confirma cada llave. **Todo bajo** baja las seis a la vez y deja ARM y el modo como estaban. Usá **Detener** para terminar el control. Solo se guardan los nombres y la cantidad de posiciones. Cada sesión empieza con las seis en baja.

Si la ventana pierde el foco, el mando se detiene. El video queda visible si la C5 sigue enviando datos. Al volver, el visor puede preparar la misma C3 autorizada. Revisá las condiciones del banco antes de tocar **Iniciar otra vez**. **Copiar diagnóstico** exporta los últimos cinco cierres de este navegador con motivo, duración, intervalo máximo entre controles, último acuse de recibo, modo y estado del video. Omite el puerto, la frase de enlace y las teclas.

Abrí **Telemetría** para ver los gráficos junto a la imagen. Después de desconectar, elegí **Guardar CSV** o **Revisar**. **Abrir CSV** permite revisar una sesión local.

### Leer los indicadores

- **fps** en vivo con la C5 cuenta imágenes completas recibidas por segundo. Todas las filas de brillo deben llegar con el mismo número de imagen y pasar la verificación. Las filas repetidas y los paquetes de color no suman. Este contador mide recepción. El navegador puede dibujar menos imágenes.
- **≈** en los ajustes divide las filas recibidas por USB o dibujadas por el visor por la altura de la imagen. La imagen puede renovarse aun con 0 fps completos. En una toma de 8 s del Air75 en R3 con usbvideo14, la C5 recibió 29,3 imágenes equivalentes por segundo, con una mediana de 94,5 filas de 120 por imagen. Se desconoce la demora de la cámara a la pantalla.
- **Parcial** aparece cuando se renueva menos de la mitad de las filas en 350 ms. Se apaga al llegar al 65 %. **Pausa** indica 400 ms sin filas de brillo. Probá **Rápido**, revisá el cable y confirmá el canal del transmisor.
- **Imagen → Detectar objetos** funciona localmente con un ajuste de confianza. Para el visor desde el código fuente prepará el detector una vez con los comandos siguientes. Los archivos portátiles lo incluyen. [Probar el ejemplo](http://127.0.0.1:8785/?lang=es&demo=objects).

## Tests / Pruebas

Run from the repository root with Node.js 20.20.1 or 24. The first build downloads and checks the model. The browser tests use Playwright 1.66.1, Chromium, WebKit and simulated devices.

Ejecutá desde la raíz del repositorio con Node.js 20.20.1 o 24. La primera compilación descarga y comprueba el modelo. Las pruebas de navegador usan Playwright 1.66.1, Chromium, WebKit y dispositivos simulados.

```sh
npm ci --prefix web --ignore-scripts
npm --prefix web run model
npm --prefix web run portable
node --test web/tests/*.test.mjs
node web/tests/recording.mjs web/sample.stream
node web/tests/colors.cjs chromium
node web/tests/modes.cjs chromium
# C compiler required / Requiere compilador de C
node web/tests/lines.cjs chromium
node web/tests/line-recovery.cjs chromium
for test in arm aux console control-sizes reopen station telemetry; do
  node "web/tests/$test.cjs" chromium
done
node web/tests/continuity.cjs
node web/tests/recovery.cjs
node web/tests/smooth.cjs
node web/tests/enlarge.cjs
node web/tests/power.cjs
node web/tests/continuous.cjs both both 3 sizes
for test in browser camera locale favorites objects flight; do
  node "web/tests/$test.cjs"
  PORTABLE=1 node "web/tests/$test.cjs"
done
```

## Sources / Fuentes

- [C5VRX](https://github.com/Twotoz/C5VRX) · Twotoz and contributors · [reference simulation / simulación de referencia](https://github.com/Twotoz/C5VRX/tree/e8f1469c53659db68589fdc4f10cc14ff97ebf9f)
- [c5vrx-groundstation](https://github.com/Ad4mk0/c5vrx-groundstation/tree/c435eda3d12a765e2ce785acdc9ee0de5af9a1b6) · Adam Mikulášek · USB extension and row format / extensión USB y formato de filas · [MIT](LICENSE-groundstation.txt)
- [TensorFlow.js COCO-SSD](https://github.com/tensorflow/tfjs-models/tree/master/coco-ssd) · SSDLite MobileNet V2 · [Chelsea](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.chelsea) · Stefan van der Walt · CC0 · [Notices / Avisos](NOTICE-model.txt)
- [Web Serial](https://developer.chrome.com/docs/capabilities/serial/) · [WebUSB](https://developer.chrome.com/docs/capabilities/usb) · [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

The radio illustration is drawn by `radio/layout.mjs` from the received channels.

El dibujo del mando se genera en `radio/layout.mjs` con los canales recibidos.

### Reference decoder / Decodificador de referencia

Use the two revisions above for `GROUND` and `C5VRX`, a C compiler and Python with NumPy, Pillow and SciPy.

Usá las dos revisiones anteriores en `GROUND` y `C5VRX`, un compilador de C y Python con NumPy, Pillow y SciPy.

```sh
make -C "$GROUND/sim"
python3 "$GROUND/sim/run_sim.py" --c5vrx "$C5VRX" --std PAL NTSC --fields 14 --cnr 25 --usb-kbps 800 --four-bit --out build/web-tests/output/4
python3 "$GROUND/sim/run_sim.py" --c5vrx "$C5VRX" --std PAL NTSC --fields 14 --cnr 25 --usb-kbps 800 --out build/web-tests/output/8
python3 web/tests/parity.py "$GROUND" build/web-tests/output/4/*.stream build/web-tests/output/8/*.stream
```

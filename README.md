<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/wordmark-dark.svg">
  <img src="docs/media/wordmark.svg" alt="esp-fpv" width="364">
</picture>

**An early experiment towards flying a drone with ESP boards, from the web browser and native apps, over a USB or OTG cable.**

[English](#english) · [Español](#español) · [Try without a board](#try-it-without-hardware) · [Set up video](#set-up-video) · [Set up control](#set-up-control)

[![esp-fpv in Chrome: live picture from an Air75, sticks, ARM, flight modes, AUX switches and telemetry in one window](docs/media/command-center-en.jpg)](docs/media/demo.mp4)

**A command center in the browser.** Live analog video from an ESP32-C5, control through an ESP32-C3 and the telemetry of the drone, together in one window.

**Un centro de mando en el navegador.** El video analógico en vivo de una ESP32-C5, el control con una ESP32-C3 y la telemetría del dron, juntos en una ventana.

[Watch the demonstration · Ver la demostración](docs/media/demo.mp4)

<sub>Experimental, for the bench: propellers off, at your own risk. [Notice](#safety-and-liability) · Experimental, para banco: sin hélices y bajo tu propio riesgo. [Aviso](#seguridad-y-responsabilidad)</sub>

## English

An **ESP32-C5** receives the drone’s analog video. A second board handles **ExpressLRS** control. Both use their built-in Wi-Fi radios, so the setup needs neither a dedicated video receiver chip nor a LoRa module.

### Command center

| Video | Control | Telemetry |
| --- | --- | --- |
| Analog 5.8 GHz in NTSC color, up to 320 × 240 | Two sticks from the keyboard or on the screen | Battery, current and consumption |
| 48 channels with **Find my drone** | **ARM** as a switch, on the screen or with R | Attitude, horizon and heading |
| Fast, Detail and Sharp while you watch | Angle, Horizon and Air, confirmed by the drone | Link quality, signal and drone replies |
| Photos and clips saved on the computer | Six AUX switches with three positions | Video signal, pictures per second and board temperature |

[![ESP32-C5 live video and ESP32-C3 controls beside the Air75](docs/media/demo.webp)](docs/media/demo.mp4)

*The page and the Air75 on the bench, recorded at the same time. The captures on this page use the picture and the values of such a session.* [Full demonstration](docs/media/demo.mp4) · [Still](docs/media/demo-poster.jpg)

### Try it without hardware

Download the repository as a ZIP and extract it. With Node.js 20 or newer, run `node web/server.mjs` from the extracted folder. On macOS, you can also open `web/Abrir.command`. If macOS blocks it, run the same Node.js command in Terminal.

[Open the local viewer](http://127.0.0.1:8785/?lang=en) in Chrome or Edge. Choose **Try without a board** to see a test card and explore the channels. **Stop test** returns to the connection screen.

| Air75 on B1 · 320 × 240 | Connection screen |
| --- | --- |
| ![Color picture from the Air75 in Chrome](docs/media/video-en.jpg) | ![Viewer before connecting](docs/media/start-en.png) |

### Waveshare C5 display

[10 web screenshots](docs/c5-lcd.md#english) · [10 LCD menu options](docs/c5-lcd.md#lcd-menu) · [Install the LCD firmware](video/firmware/lcd/README.md#write-the-ready-program) · [BOOT controls](video/firmware/lcd/README.md#tune-with-boot)

| The picture in the browser | Scan and hold a channel |
| --- | --- |
| [![Picture of the Air75, channel, signal bar and microSD](docs/media/lcd147-video-en.png)](docs/c5-lcd.md#video-test) | [![48 channels during a scan](docs/media/lcd147-scan-en.png)](docs/c5-lcd.md#scan) |

The gallery also shows the receiver settings, recording, downloads and picture diagnostics.

### What you need

| Goal | Board | Connection |
| --- | --- | --- |
| See video | [XIAO ESP32-C5](https://www.seeedstudio.com/Seeed-Studio-XIAO-ESP32C5-p-6609.html), 8 MB flash and 8 MB PSRAM, USD 6.90 | 5.8 GHz U.FL antenna and USB-C data cable |
| Watch on the LCD or in ESP-FPV and record to microSD | [Waveshare ESP32-C5-LCD-1.47](video/firmware/lcd/README.md#english), separate 4 MB firmware | USB-C power, optional microSD for recordings and preferences. [USB modes and downloads](video/firmware/lcd/README.md#connect-to-esp-fpv) |
| Try the controls | ESP32-C3, 2 MiB layout, or ESP8266EX, 160 MHz and 4 MiB | Native USB for C3, CH340 for ESP8266 |
| Watch an existing remote | ESP32-C6, 4 MiB | Native USB, receiver only |

For video and radio together on a computer, connect **two boards** with separate USB data cables. Connect only the C5 the first time. Select its USB port, then plug in the C3. Chrome can show the same name for both. Once you see live video, choose **Radio → Open Controls with video** and select the radio port. Use a USB OTG data cable for a compatible Android phone.

**Video compatibility** covers analog 5.8 GHz, including the BETAFPV Air75. The viewer lists 48 channels in bands R, A, B, E, F and L. DJI, HDZero and Walksnail digital video use incompatible signals. **Radio compatibility** targets ExpressLRS 3.x at 2.4 GHz and 250 Hz.

### Where it runs

| Platform | Video | Control and telemetry |
| --- | --- | --- |
| Computer, Chrome or Edge | ESP32-C5 by USB, in color | ESP32-C3 by USB, on the same page |
| [Android app](docs/phone-apps.md) over OTG | Preview, in color | Preview |
| [iPhone app](ios/README.md) | Preview, shared by the computer over Wi-Fi | — |

Bench sessions with a BETAFPV Air75: live NTSC color at 320 × 240, automatic channel search, arming, throttle, flight modes and telemetry. [Status of each part](docs/status.md)

### Set up video

1. Attach the U.FL antenna **before powering the C5**. Leave its pins free and use a data cable.
2. Back up the board and [write the supplied receiver image](video/firmware/README.md#write-it-to-the-board) with esptool 5. The image is ready to flash. Building it from source requires ESP-IDF.
3. Start the [local viewer](#try-it-without-hardware). Choose **Connect via USB** and select the C5 port.
4. Use **Find my drone**. Check the band and channel against the transmitter. A match shows the camera picture and the channel. Tap the channel to tune manually.

![Channel selector over the picture of the Air75](docs/media/channels-en.jpg)

With usbvideo23 or later, choose **Fast** for motion at 160 × 240, **Detail** for text at 240 × 240, or **Sharp** at 320 × 240 next to the channel in Video or Controls. All three accept NTSC color. Check **Image → Signal color** to see if the receiver has a color signal. Photos and clips stay on the computer. For local object detection, run `npm ci --prefix web --ignore-scripts` and `npm --prefix web run model` once, then reload the page. [Viewer guide](web/README.md#english)

### Set up control

1. Remove the propellers, secure the drone and switch off its remote. Leave the battery disconnected until prompted. Point a fan at the drone and keep its video antenna attached. Set up and check the [Betaflight failsafe](https://betaflight.com/docs/wiki/guides/current/Failsafe). Use one transmitter at a time. Follow the [Betaflight bench precautions](https://betaflight.com/docs/wiki/guides/current/Safety).
2. Only the C5 includes a ready-to-flash image. [Build the radio firmware](docs/usb-radio.md#build-and-test) with ESP-IDF for the C3 or Arduino CLI for the ESP8266, then [install it](docs/usb-radio.md#firmware). Keep the video port separate. For both functions, connect live video first.
3. Open **Controls**. Choose the board, click **Connect** and select its USB port. For a new profile, choose **Link** and enter your equipment’s ExpressLRS binding phrase. On the ESP8266 hold **FLASH** while saving.
4. **Profile saved** means the board is not transmitting yet. Confirm the bench conditions and press **Start disarmed**. Wait for the drone’s reply. Older firmware needs a second confirmation for a disarmed session.
5. Only a C3 with DRIVE65 in **Controls** accepts arming requests. The page limits throttle to 20%. Other software can request more. Press **ARM** or **R** and wait for the drone to report **ARMED**. Press it again to disarm.
6. Select a mode with its button or **M**. The selected mode lights up. The line below it shows the actual reply from the aircraft. **Air** requires a C3 that reports three modes. **L&R** is reserved.
7. **Throttle stays where you leave it.** Space centers the sticks and lowers throttle without disarming. Motors can keep spinning at minimum throttle. DRIVE65 has no fixed time limit. The board ends the session after 0.28 seconds without a command.
8. Disarm and wait for confirmation. Press **Stop** or Esc, wait for the motors to stop and disconnect the battery. Unplugging the board sends no disarm command. On signal loss the drone follows its failsafe settings. [Radio limits](docs/usb-radio.md#limits)

To monitor an existing remote, select **ESP32-C6** instead. The C6 listens without transmitting. [Radio evidence](docs/usb-radio.md#status)

### How it works

```text
  DRONE                                      ESP BOARD     USB   BROWSER / APP
+---------------+                          +----------+        +-----------------------+
| camera        | ~~~~ 5.8 GHz analog ~~~> | ESP32-C5 | -----> | picture               |
+---------------+                          +----------+        +-----------------------+
| ELRS receiver | <~~~~~ 2.4 GHz LoRa ~~~~ | ESP32-C3 | <----- | sticks                |
|               | ~~~~~~ telemetry ~~~~~~> |          | -----> | battery, link, mode   |
+---------------+                          +----------+        +-----------------------+
```

The C5 reads [40 million samples per second](video/firmware/src/vidcap.h), follows the analog scan lines and sends brightness and color data over USB. The viewer updates the rows as they arrive. A missing row can retain its previous contents. The receiver also supports [whole signal lines](docs/usb-video.md#whole-signal-lines) for experimental processing on the computer.

The control panel sends stick positions to the C3 over USB. The C3 encodes them as ExpressLRS packets. The panel shows link quality, mode and battery voltage from the return path.

### Video performance

In a 33-second [usbvideo30 bench session](video/firmware/README.md), the C5 received NTSC color from the Air75 at **320 × 240**, averaging **18 pictures/s and 885 kB/s**. A second board handled control throughout.

The [usbvideo23 test card](docs/video-measurements.md#usbvideo23) delivered 30.0, 20.0 and 20.0 row-equivalent pictures per second in Fast, Detail and Sharp at 4 bits. A field updates part of the image every 1/60 s on NTSC. Each picture spans two or three fields. The figures below come from earlier builds.

Air75 on R3, NTSC, 160 × 120. Each rate is the number of brightness rows per second divided by 120.

```text
build    refresh rate
    4    ######                                     8.3 Hz
   10    ###############                           23.0 Hz
   11    ################                          24.7 Hz
   14    ####################                      29.3 Hz
   21    #######################################   58.2 Hz
         |            |            |             |
         0           20           40            60
```

In a 12-second v21 Fast capture, **646 of 651** pictures contained all 120 brightness rows. That works out to **53.8 complete pictures per second** at the USB port. The row-equivalent rate includes repeated rows. [All recordings](docs/video-measurements.md#refresh-by-build) · [Receiver measurements](video/firmware/README.md) · [How to check a recording](docs/video-measurements.md#check-another-recording)

### Other ways to see analog video

| Device | USD | Picture or display | Screen |
| --- | ---: | --- | --- |
| [XIAO ESP32-C5](https://www.seeedstudio.com/Seeed-Studio-XIAO-ESP32C5-p-6609.html) | 6.90 | 320 × 240 color | Computer |
| [Eachine ROTG01](https://www.eachine.com/Eachine-ROTG01-UVC-OTG-5.8G-150CH-Full-Channel-FPV-Receiver-For-Android-Mobile-Phone-Smartphone-p-843.html) | 29.99 | [640 × 480 USB output](https://brushlesswhoop.com/usb-otg-fpv-receivers/) | Phone |
| [BETAFPV VR04](https://betafpv.com/products/vr04-fpv-goggles) | 82.99 | 800 × 480 | Built in |
| [Skyzone Cobra X V4](https://www.skyzonefpv.com/products/skyzone-cobra-x-v2-5-8ghz-48ch-steadyview-receiver-fpv-goggles-with-dvr) | 292 | 1280 × 720 | Built in |

Manufacturer prices in USD on December 28, 2026. The C5 price covers the board. Goggles offer a larger image on a dedicated display without a computer. Display resolution and USB output describe different stages of the signal.

### Troubleshooting

| Symptom | Check |
| --- | --- |
| Empty port list | Use a data cable, select the right board and close other serial monitors. |
| No picture | Check the antenna, analog transmitter and exact channel. |
| Wrong image | Choose **Try next** or select the band and channel manually. |
| **Partial**, **Paused** or jumping picture | Stop recording, try **Fast**, then check USB and reception. |
| Radio panel unavailable | Stop the test card or file replay. For a combined view, start live video first. |

### Next steps

More rows per picture, color in the Android app, the picture on an iPhone and both boards on one phone.

### Components

- [`video/firmware`](video/firmware/README.md) · Receiver program for the ESP32-C5, based on [C5VRX](https://github.com/Twotoz/C5VRX)
- [`web`](web/README.md) · Viewer and radio panel
- [`radio/firmware`](docs/control.md) · Control and telemetry on an ESP32-C3
- [`radio/esp8266`](radio/esp8266/README.md) · Control on an ESP8266
- [`radio/c6`](radio/c6/README.md) · Monitor on an ESP32-C6
- [`android`](docs/phone-apps.md) · Android app for video and radio
- [`ios`](ios/README.md) · iPhone app for the video shared by the computer
- [`tools/share`](tools/share/README.md) · Local video sharing for Safari and other phone browsers

### Build and test

- Receiver program · `./video/firmware/build.sh` and `./video/firmware/test.sh`
- Viewer · `node --test web/tests/*.test.mjs`
- Radio · `./radio/test.sh`
- Android · `./android/build.sh`

### Safety and liability

**Use at your own risk.** esp-fpv is experimental software for bench use, provided as is and without warranty of any kind. Remove the propellers and secure the drone before you connect it: the motors can turn. The demonstration shows fitted propellers. Use one transmitter at a time and follow the [Betaflight bench precautions](https://betaflight.com/docs/wiki/guides/current/Safety). You are responsible for your equipment, for the safety of people around you and for the radio rules of your country. The authors accept no liability for damage, injury or loss.

### Credits and licenses

[C5VRX](https://github.com/Twotoz/C5VRX) by Twotoz and contributors provides the video receiver. [c5vrx-groundstation](https://github.com/Ad4mk0/c5vrx-groundstation) by Adam Mikulášek provides the USB video foundation. The radio work builds on [ESP-SDR](https://github.com/ESPARGOS/esp-sdr) by ESPARGOS, [ExpressLRS](https://github.com/ExpressLRS/ExpressLRS) and [villimikko’s receiver](https://github.com/villimikko/esp32-s3-elrs-receiver).

[GPL-3.0](LICENSE) applies to the project. The [notices](NOTICE) and [component licenses](docs/sources.md) list separate terms, including the transmit sequence.

[USB packet format](docs/usb-video.md) · [Rebuild the artwork](tools/draw-mark.mjs)

---

## Español

**Un experimento temprano para volar un dron con placas ESP, desde el navegador y apps nativas, por cable USB u OTG.**

La **ESP32-C5** recibe el video analógico del dron. Una segunda placa se encarga del control **ExpressLRS**. Ambas usan sus propias radios Wi-Fi, sin un chip receptor de video ni un módulo LoRa adicionales.

[Configurar video](#configurar-video) · [Configurar el control](#configurar-el-control) · [Ver la demostración](docs/media/demo.mp4)

### Centro de mando

[![esp-fpv en Chrome: imagen en vivo de un Air75, sticks, ARM, modos de vuelo, llaves AUX y telemetría en una ventana](docs/media/command-center-es.jpg)](docs/media/demo.mp4)

| Video | Control | Telemetría |
| --- | --- | --- |
| Analógico de 5,8 GHz en color NTSC, hasta 320 × 240 | Dos sticks con el teclado o en la pantalla | Batería, corriente y consumo |
| 48 canales con **Buscar mi dron** | **ARM** como una llave, en pantalla o con R | Inclinación, horizonte y rumbo |
| Rápido, Detalle y Nítido mientras mirás | Ángulo, Horizonte y Air, confirmados por el dron | Calidad del enlace, señal y respuestas del dron |
| Fotos y clips guardados en la computadora | Seis llaves AUX de tres posiciones | Señal de video, imágenes por segundo y temperatura de la placa |

Las capturas de esta página usan la imagen y los valores de una sesión en banco con el Air75.

### Probar sin placa

Descargá el ZIP del repositorio y descomprimilo. Con Node.js 20 o posterior, ejecutá `node web/server.mjs` desde la carpeta extraída. En macOS también podés abrir `web/Abrir.command`. Si macOS no lo abre, usá el mismo comando de Node.js en Terminal.

[Abrí el visor local](http://127.0.0.1:8785/?lang=es) en Chrome o Edge. Elegí **Probar sin placa** para ver una carta de ajuste y explorar los canales. **Detener prueba** vuelve a la pantalla de conexión.

| Señal del Air75 en B1 · 320 × 240 | Pantalla de conexión |
| --- | --- |
| ![Imagen en color del Air75 en Chrome](docs/media/video-es.jpg) | ![Visor antes de conectar la placa](docs/media/start-es.png) |

### Pantalla C5 de Waveshare

[10 capturas del visor](docs/c5-lcd.md#español) · [10 opciones del menú de la placa](docs/c5-lcd.md#menú-de-la-placa) · [Instalar el firmware de la pantalla](video/firmware/lcd/README.md#grabar-el-programa-listo) · [Controles de BOOT](video/firmware/lcd/README.md#sintonizar-con-boot)

| La imagen en el navegador | Buscar y fijar un canal |
| --- | --- |
| [![Imagen del Air75, canal, barra de señal y microSD](docs/media/lcd147-video-es.png)](docs/c5-lcd.md#prueba-de-video) | [![Los 48 canales durante la búsqueda](docs/media/lcd147-scan-es.png)](docs/c5-lcd.md#buscar) |

La galería también muestra los ajustes del receptor, la grabación, las descargas y el diagnóstico de imagen.

### Qué necesitás

| Objetivo | Placa | Conexión |
| --- | --- | --- |
| Ver video | [XIAO ESP32-C5](https://www.seeedstudio.com/Seeed-Studio-XIAO-ESP32C5-p-6609.html), 8 MB de flash y 8 MB de PSRAM, USD 6,90 | Antena de 5,8 GHz con U.FL y cable USB-C de datos |
| Ver en la pantalla o en ESP-FPV y grabar en la microSD | [Waveshare ESP32-C5-LCD-1.47](video/firmware/lcd/README.md#español), firmware propio de 4 MB | Alimentación USB-C, microSD opcional para grabar y guardar ajustes. [Modos USB y descargas](video/firmware/lcd/README.md#configurar-desde-esp-fpv) |
| Probar el control | ESP32-C3 con distribución de 2 MiB o ESP8266EX de 160 MHz y 4 MiB | USB nativo en C3, CH340 en ESP8266 |
| Ver un mando existente | ESP32-C6 de 4 MiB | USB nativo, solo recepción |

Para usar video y radio juntos en una computadora, conectá **dos placas** con cables USB de datos separados. La primera vez conectá solo la C5. Elegí su puerto USB y después enchufá la C3. Chrome puede mostrar el mismo nombre para ambas. Con imagen en vivo, elegí **Radio → Abrir Controles con video** y seleccioná el puerto de la radio. Para un teléfono Android compatible usá un cable USB OTG de datos.

**Video compatible** con señales analógicas de 5,8 GHz, como la del BETAFPV Air75. El visor ofrece 48 canales en las bandas R, A, B, E, F y L. Las señales digitales de DJI, HDZero y Walksnail son incompatibles. **Radio** para ExpressLRS 3.x a 2,4 GHz y 250 Hz.

### Dónde funciona

| Plataforma | Video | Control y telemetría |
| --- | --- | --- |
| Computadora, Chrome o Edge | ESP32-C5 por USB, en color | ESP32-C3 por USB, en la misma página |
| [App Android](docs/phone-apps.md#español) por OTG | Vista previa, en color | Vista previa |
| [App iPhone](ios/README.md#español) | Vista previa, compartida por la computadora por Wi-Fi | — |

Sesiones en banco con un BETAFPV Air75: color NTSC en vivo a 320 × 240, búsqueda automática de canal, armado, gas, modos de vuelo y telemetría. [Estado de cada parte](docs/status.md#español)

### Configurar video

1. Colocá la antena U.FL **antes de alimentar la C5**. Dejá libres los pines y usá un cable de datos.
2. Hacé una copia de la placa y [grabá el receptor incluido](video/firmware/README.md#grabarlo-en-la-placa) con esptool 5. La imagen está lista para grabar. Para compilarla desde el código necesitás ESP-IDF.
3. Iniciá el [visor local](#probar-sin-placa). Tocá **Conectar por USB** y elegí el puerto de la C5.
4. Tocá **Buscar mi dron**. Compará la banda y el canal con los del transmisor. Al sintonizar vas a ver la imagen de la cámara y el canal. Tocá el canal para elegirlo a mano.

![Selector de canales sobre la imagen del Air75](docs/media/channels-es.jpg)

Desde usbvideo23, elegí **Rápido** para movimiento a 160 × 240, **Detalle** para leer texto a 240 × 240 o **Nítido** a 320 × 240 junto al canal en Video o Controles. Los tres admiten color NTSC. En **Imagen → Color de la señal** podés ver si la C5 está recibiendo color. Las fotos y los clips quedan en la computadora. Para detectar objetos localmente, ejecutá `npm ci --prefix web --ignore-scripts` y `npm --prefix web run model` una vez y recargá la página. [Guía del visor](web/README.md#español)

### Configurar el control

1. Sacá las hélices, sujetá el dron y apagá su control remoto. Dejá la batería desconectada hasta que la pantalla te la pida. Apuntá un ventilador al dron y dejá la antena de video conectada. Configurá y comprobá el [failsafe de Betaflight](https://betaflight.com/docs/wiki/guides/current/Failsafe). Usá un solo transmisor a la vez. Seguí las [precauciones de Betaflight](https://betaflight.com/docs/wiki/guides/current/Safety).
2. Solo la C5 incluye una imagen lista para grabar. [Compilá el firmware de radio](docs/usb-radio.md#compilar-y-probar) con ESP-IDF para la C3 o Arduino CLI para la ESP8266 y [grabalo en la placa](docs/usb-radio.md#grabar-el-firmware). Dejá el puerto de video separado. Para usar las dos funciones, conectá primero el video en vivo.
3. Abrí **Controles**. Elegí la placa, tocá **Conectar** y seleccioná su puerto USB. Para crear un perfil, elegí **Enlazar** y escribí la frase de enlace ExpressLRS de tu equipo. En la ESP8266 mantené pulsado **FLASH** al guardar.
4. **Perfil guardado** indica que la placa aún no transmite. Confirmá las condiciones del banco y tocá **Iniciar desarmado**. Esperá la respuesta del dron. El firmware anterior requiere otra confirmación para la sesión desarmada.
5. Solo una C3 con DRIVE65 en **Controles** admite pedidos de armado. La página limita el gas al 20 %. Otro programa puede pedir más. Tocá **ARM** o **R** y esperá que el dron informe **ARMADO**. Volvé a pulsar **ARM** o **R** para desarmar.
6. Elegí el modo con su botón o con **M**. Se ilumina el elegido y debajo aparece lo que informa el dron. **Air** requiere una C3 que anuncie tres modos. **L&R** queda reservado.
7. **El gas queda donde lo soltás.** Espacio centra los sticks y baja el gas sin desarmar. Los motores pueden seguir girando con el gas al mínimo. DRIVE65 no tiene un plazo fijo. La placa termina la sesión tras 0,28 segundos sin comandos.
8. Desarmá y esperá la confirmación. Pulsá **Detener** o Esc, esperá a que paren los motores y desconectá la batería. Desenchufar la placa no envía la orden de desarmar. Al perder señal, el dron sigue su configuración de failsafe. [Límites de la radio](docs/usb-radio.md#límites)

Para ver un mando existente, seleccioná **ESP32-C6**. La C6 escucha sin transmitir. [Pruebas de radio](docs/usb-radio.md#estado)

### Cómo funciona

```text
  DRON                                       PLACA ESP     USB   NAVEGADOR / APP
+---------------+                          +----------+        +-----------------------+
| cámara        | ~~ 5,8 GHz analógico ~~> | ESP32-C5 | -----> | imagen                |
+---------------+                          +----------+        +-----------------------+
| receptor ELRS | <~~~~~ 2,4 GHz LoRa ~~~~ | ESP32-C3 | <----- | palancas              |
|               | ~~~~~~ telemetría ~~~~~> |          | -----> | batería, enlace, modo |
+---------------+                          +----------+        +-----------------------+
```

La C5 lee [40 millones de muestras por segundo](video/firmware/src/vidcap.h), sigue las líneas del video analógico y manda el brillo y el color por USB. El visor actualiza las filas a medida que llegan. Una fila faltante puede conservar el contenido anterior. El receptor también puede enviar [líneas completas de la señal](docs/usb-video.md#líneas-completas-de-la-señal) para experimentar con el procesamiento en la computadora.

El panel manda la posición de los sticks a la C3 por USB. La C3 la codifica en paquetes ExpressLRS. El panel muestra calidad del enlace, modo y voltaje de batería en el retorno.

### Rendimiento del video

En una [prueba de 33 segundos con usbvideo30](video/firmware/README.md#español), la C5 recibió la señal NTSC en color del Air75 a **320 × 240**, con un promedio de **18 imágenes/s y 885 kB/s**. La C3 mantuvo el control por otro cable USB.

La [carta de ajuste de usbvideo23](docs/video-measurements.md#carta-de-ajuste-de-usbvideo23) entregó 30,0, 20,0 y 20,0 imágenes equivalentes por segundo en Rápido, Detalle y Nítido a 4 bits. En NTSC cada campo actualiza parte de la imagen cada 1/60 s. Una imagen ocupa dos o tres campos. Las medidas siguientes corresponden a versiones anteriores.

Air75 en R3, NTSC, 160 × 120. Cada frecuencia se calcula dividiendo por 120 las filas de brillo recibidas por segundo.

```text
versión  frecuencia
    4    ######                                     8,3 Hz
   10    ###############                           23,0 Hz
   11    ################                          24,7 Hz
   14    ####################                      29,3 Hz
   21    #######################################   58,2 Hz
         |            |            |             |
         0           20           40            60
```

En una captura de 12 segundos con v21 en modo Rápido llegaron las 120 filas de brillo en **646 de 651** imágenes. Son **53,8 imágenes completas por segundo** en el puerto USB. El cálculo por filas incluye las repetidas. [Todas las grabaciones](docs/video-measurements.md#refresco-por-versión) · [Mediciones del receptor](video/firmware/README.md#español) · [Cómo comprobar una grabación](docs/video-measurements.md#comprobar-otra-grabación)

### Otras formas de ver video analógico

| Equipo | USD | Imagen | Pantalla |
| --- | ---: | --- | --- |
| [XIAO ESP32-C5](https://www.seeedstudio.com/Seeed-Studio-XIAO-ESP32C5-p-6609.html) | 6,90 | 320 × 240 en color | Computadora |
| [Eachine ROTG01](https://www.eachine.com/Eachine-ROTG01-UVC-OTG-5.8G-150CH-Full-Channel-FPV-Receiver-For-Android-Mobile-Phone-Smartphone-p-843.html) | 29,99 | [Salida USB de 640 × 480](https://brushlesswhoop.com/usb-otg-fpv-receivers/) | Teléfono |
| [BETAFPV VR04](https://betafpv.com/products/vr04-fpv-goggles) | 82,99 | 800 × 480 | Integrada |
| [Skyzone Cobra X V4](https://www.skyzonefpv.com/products/skyzone-cobra-x-v2-5-8ghz-48ch-steadyview-receiver-fpv-goggles-with-dvr) | 292 | 1280 × 720 | Integrada |

Precios de los fabricantes en USD al 28 de diciembre de 2026. El precio de la C5 corresponde a la placa. Las gafas ofrecen una imagen más grande en una pantalla propia sin depender de una computadora. La resolución de pantalla y la salida USB describen etapas distintas de la señal.

### Resolver problemas

| Síntoma | Qué revisar |
| --- | --- |
| La lista de puertos está vacía | Usá un cable de datos, elegí la placa correcta y cerrá otros monitores serie. |
| No hay imagen | Revisá la antena, el transmisor analógico y el canal exacto. |
| Aparece otra imagen | Tocá **Probar otro** o elegí la banda y el canal a mano. |
| **Parcial**, **Pausa** o saltos de imagen | Detené la grabación, probá **Rápido** y revisá el USB y la recepción. |
| Radio no disponible | Cerrá la prueba o el archivo. Para usar ambas funciones, iniciá primero el video en vivo. |

### Próximos pasos

Más filas por imagen, color en la app de Android, la imagen en un iPhone y las dos placas en un teléfono.

### Componentes

- [`video/firmware`](video/firmware/README.md#español) · Programa receptor para la ESP32-C5, basado en [C5VRX](https://github.com/Twotoz/C5VRX)
- [`web`](web/README.md#español) · Visor y panel de radio
- [`radio/firmware`](docs/control.md#español) · Control y telemetría en una ESP32-C3
- [`radio/esp8266`](radio/esp8266/README.md#español) · Control en una ESP8266
- [`radio/c6`](radio/c6/README.md#español) · Monitor en una ESP32-C6
- [`android`](docs/phone-apps.md#español) · App de Android para video y radio
- [`ios`](ios/README.md#español) · App para iPhone que recibe el video compartido por la computadora
- [`tools/share`](tools/share/README.md#español) · Video por la red local para Safari y otros navegadores del teléfono

### Compilar y probar

- Programa receptor · `./video/firmware/build.sh` y `./video/firmware/test.sh`
- Visor · `node --test web/tests/*.test.mjs`
- Radio · `./radio/test.sh`
- Android · `./android/build.sh`

### Seguridad y responsabilidad

**Usalo bajo tu propio riesgo.** esp-fpv es software experimental para uso en banco, entregado tal como está y sin garantía de ningún tipo. Sacá las hélices y sujetá el dron antes de conectarlo: los motores pueden girar. En la demostración siguen puestas. Usá un solo transmisor a la vez y seguí las [precauciones de Betaflight](https://betaflight.com/docs/wiki/guides/current/Safety). Sos responsable de tu equipo, de la seguridad de las personas a tu alrededor y de cumplir las normas de radio de tu país. Los autores no responden por daños, lesiones ni pérdidas.

### Créditos y licencias

[C5VRX](https://github.com/Twotoz/C5VRX) de Twotoz y colaboradores aporta el receptor de video. [c5vrx-groundstation](https://github.com/Ad4mk0/c5vrx-groundstation) de Adam Mikulášek aporta la base del video por USB. La radio se apoya en [ESP-SDR](https://github.com/ESPARGOS/esp-sdr) de ESPARGOS, [ExpressLRS](https://github.com/ExpressLRS/ExpressLRS) y [el receptor de villimikko](https://github.com/villimikko/esp32-s3-elrs-receiver).

El proyecto usa [GPL-3.0](LICENSE). Los [avisos](NOTICE) y las [licencias de los componentes](docs/sources.md#español) detallan las condiciones particulares, incluidas las de la secuencia de transmisión.

[Formato de los paquetes USB](docs/usb-video.md#español) · [Regenerar los gráficos](tools/draw-mark.mjs)

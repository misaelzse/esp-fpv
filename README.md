# esp-fpv

**En desarrollo · Work in progress**

[Español](#español) · [English](#english) · [Visor / Viewer](web/README.md) · [Programa de la C5 / C5 program](video/firmware/README.md) · [Radio](docs/usb-radio.md)

[![Video de un dron en el navegador, recibido por una ESP32-C5](docs/media/demo.webp)](docs/media/demo.mp4)

## Español

Ver en el navegador el video analógico de 5,8 GHz de un dron, con una sola placa: una XIAO ESP32-C5 de unos 7 dólares conectada por USB. Sin goggles, sin capturadora y sin instalar nada.

> **No sirve para volar.** La imagen llega con un retardo que todavía no está medido, y le faltan líneas. Usalo en el banco, con el dron sujeto y sin hélices. Revisá las [precauciones de Betaflight](https://betaflight.com/docs/wiki/guides/current/Safety).

| | |
| --- | --- |
| ![Imagen en color de la cámara del dron](docs/media/drone-color.jpg) | ![Pantalla de inicio del visor](docs/media/start-es.png) |
| La cámara de un Air65 en el canal R3, 160 × 120, en color | Inicio: conectar la placa o probar sin placa |

### Qué funciona hoy

| Parte | Estado |
| --- | --- |
| **Visor en el navegador** | Probado con un dron real y Chrome en una Mac |
| **Programa de la ESP32-C5** | Probado en la placa. Color en NTSC a 160 × 120, gris hasta 320 × 240 |
| **Calidad de la imagen** | En desarrollo. Se renueva unas 33 veces por segundo, pero a la imagen típica le llegan 94 de sus 120 líneas. Las demás muestran lo anterior |
| **App de Android** | Compila y pasa sus pruebas. Falta probarla en un teléfono real |
| **App de iPhone** | En desarrollo. Un iPhone no puede leer la placa por cable, así que va a recibir la imagen por Wi-Fi |
| **Radio y mando** | Experimental, solo para banco |

### Ver el video

1. Poné la antena de 5,8 GHz en la ESP32-C5 **antes** de conectarla.
2. Grabá el [programa de la placa](video/firmware/README.md).
3. En una Mac abrí `web/Abrir.command`. En otra computadora, con Node 20 o más nuevo, ejecutá `node web/server.mjs` y entrá en [el visor](http://127.0.0.1:8785/) con Chrome o Edge.
4. Tocá **Conectar por USB**, elegí la placa y después **Buscar mi dron**.

Sin placa, tocá **Probar sin placa**: muestra una imagen de ajuste simulada.

![Selector de canales con la imagen simulada](docs/media/channels-es.png)

### Radio, mando y teléfono

1. En Mac abrí `web/Abrir.command`. En otra computadora ejecutá `node web/server.mjs` desde esta carpeta y entrá en [esp-fpv](http://127.0.0.1:8785/) con Chrome o Edge. El servidor solo escucha en la computadora local. La edición portátil se abre con `index.html`.
2. En Android 8 o superior, instalá `build/esp-fpv-debug.apk`, conectá las placas por USB host y aceptá el permiso de cada una. Usá **Conectar por USB** si conectaste una ESP8266 con CH340. Se conserva el identificador `org.espdroid.app` para actualizar una instalación con la misma firma.
3. Para usar la radio sin video entrá en **Radio** en la web o conectá solo la placa de radio en Android. Para ver video y radio a la vez, conectá una placa por función, con un hub alimentado si hace falta. En la web abrí primero el video en vivo y después **Radio**.
4. Si falta el perfil, usá **Enlazar** con la misma frase ELRS de tu equipo. Solo en la ESP8266, mantené **FLASH** apretado al guardar, con la placa ya encendida. Soltalo al terminar. La app vuelve a consultar el perfil. Una placa con perfil se conserva tal como está.

| Equipo | Función | Acceso |
| --- | --- | --- |
| XIAO ESP32-C5 con C5VRX USB | Video analógico de 5,8 GHz, canales, búsqueda y captura. Color en **Rápido** | [Visor](http://127.0.0.1:8785/) y Android |
| Capturadora UVC | Video y captura desde una cámara USB | [Web](http://127.0.0.1:8785/capturadora.html) |
| ESP32-C6, 4 MiB | Escucha de LiteRadio, SB/SC, respuestas y telemetría del AIR65 | [Radio RX](http://127.0.0.1:8785/?radio=c6) y Android |
| ESP32-C3, USB nativo | Mando de banco por ELRS de 2,4 GHz | [Radio TX](http://127.0.0.1:8785/?radio=c3) y Android |
| ESP8266EX, 4 MiB, CH340 | Segundo mando TX experimental, siempre desarmado | [Radio TX](http://127.0.0.1:8785/?radio=esp8266) y Android |

**Perfil guardado** confirma el guardado en la placa. La respuesta del AIR65 se indica por separado. La C6 escucha el enlace de la LiteRadio. Para probar un TX, apagá la LiteRadio y elegí una sola placa. La web mantiene los dos TX desarmados. La app nativa conserva los límites del [banco C3](docs/control.md). El control, el monitor y el video son independientes del USB de datos del dron.

La [guía de radio](docs/usb-radio.md) incluye las imágenes, direcciones de instalación y límites de las pruebas. La [guía del visor](web/README.md) explica las capturas, los favoritos y la detección local de objetos. En Android podés compartir el video por QR con otro teléfono en la misma red. Un iPhone puede ver ese enlace en el navegador. El mando queda en el equipo conectado por USB.

## English

Watch the analog 5.8 GHz video of a drone in the browser with a single board: a XIAO ESP32-C5 for about 7 dollars, connected over USB. No goggles, no capture card, nothing to install.

> **Not for flying.** The picture arrives with a delay that has not been measured yet, and rows are missing. Use it on the bench, with the drone secured and without propellers. Follow the [Betaflight bench precautions](https://betaflight.com/docs/wiki/guides/current/Safety).

| | |
| --- | --- |
| ![Color picture of the drone's camera](docs/media/drone-color.jpg) | ![Start page of the viewer](docs/media/start-en.png) |
| The camera of an Air65 on channel R3, 160 × 120, in color | Start page: connect the board or try without one |

### What works today

| Part | State |
| --- | --- |
| **Viewer in the browser** | Tried with a real drone and Chrome on a Mac |
| **Program of the ESP32-C5** | Tried on the board. Color for NTSC at 160 × 120, grey up to 320 × 240 |
| **Picture quality** | Work in progress. It is renewed about 33 times a second, but the typical picture gets 94 of its 120 rows. The others show what was there before |
| **Android app** | Builds and passes its tests. Not tried on a real phone yet |
| **iPhone app** | Work in progress. An iPhone cannot read the board by cable, so it will receive the picture over Wi-Fi |
| **Radio and control** | Experimental, bench only |

### Watch the video

1. Attach the 5.8 GHz antenna to the ESP32-C5 **before** you connect it.
2. Write the [program of the board](video/firmware/README.md).
3. On a Mac open `web/Abrir.command`. On another computer with Node 20 or newer run `node web/server.mjs` and open [the viewer](http://127.0.0.1:8785/?lang=en) in Chrome or Edge.
4. Press **Connect via USB**, choose the board, then **Find my drone**.

Without a board press **Try without a board**: it shows a simulated test card.

![Channel selector over the simulated picture](docs/media/channels-en.png)

### Radio, control and phone

1. Run `node web/server.mjs` with Node 20+ and open [esp-fpv in English](http://127.0.0.1:8785/?lang=en) in desktop Chrome or Edge. On macOS use `web/Abrir.command`. The portable HTML files include the detector. The source tree needs the [model build](web/README.md#reproduce-the-checks) for object detection.
2. For Android 8+ with USB host, install `build/esp-fpv-debug.apk` and grant access to each device. For a CH340 board, tap **Connect via USB**. The original package ID and a matching signing key allow updates. Connect a C5 for video, a C6 for monitoring, or a C3 or ESP8266 for bench control. Use a powered USB hub for multiple boards if needed.
3. For combined use in a browser, start live C5 or USB capture-card video and open **Radio**. Select the board and its serial port. **Link** appears for a board with empty profile storage. Enter your existing ELRS binding phrase. On an already running ESP8266 hold **FLASH** during the save, then release it. **Profile saved** is a USB confirmation. The receiver must report separately.
4. Leave the LiteRadio on for C6 monitoring. Turn it off for a single bench TX. The browser and the ESP8266 always keep the model disarmed. See the [native C3 limits](docs/control.md). Android can share video to another browser over the same network via an opt-in QR link, including to an iPhone. This does not share USB control.

### Building and checking

| Component | From the repository root |
| --- | --- |
| Android | `./android/build.sh` with JDK 17, Android SDK Platform 37 and Build Tools 37.0.0 |
| Browser | `node --test web/tests/*.test.mjs` and the [local and portable browser checks](web/README.md#reproduce-the-checks) |
| Radio | `./radio/test.sh` and [build steps for each board](docs/usb-radio.md#builds) |
| Local bundles | `python3 tools/package.py` after all builds, with outputs under `build/` |

Install a 5.8 GHz U.FL antenna before powering the XIAO ESP32-C5. Back up the correct board before installing firmware. The C5 program with color, its image and the steps to write it are in [video/firmware](video/firmware/README.md). The radio package covers the C3, C6 and ESP8266. To check the C5 on a computer with Python, NumPy and Pillow, use the pinned reference checkout.

```sh
python3 reference/c5vrx-groundstation/host/c5vrx_usbcam.py --serial "$PORT" --four-bit --png-dir build/pictures
```

The combined build was tested with simulated USB devices and synthetic radio data. A physical ESP8266 + AIR65 link and a real phone running this build remain to be checked. The [C6 notes](radio/c6/README.en.md) distinguish earlier board observations from integration tests.

See [USB video research](docs/usb-video.md), [phone app notes](docs/phone-apps.md), [sources and licenses](docs/sources.md) and [pinned downloads](tools/fetch_references.sh). The local `reference/` directory is separate from source control.

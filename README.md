<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/wordmark-dark.svg">
  <img src="docs/media/wordmark.svg" alt="esp-fpv" width="364">
</picture>

**An early experiment towards flying a drone with ESP boards, from the web browser and native apps, over a USB or OTG cable.**

[English](#english) · [Español](#español) · [Try without a board](#try-it-without-hardware) · [Set up video](#set-up-video) · [Set up control](#set-up-control)

Plug an ESP32-C5 into your computer to see live analog video in Chrome or Edge. Add an ESP32-C3 on a second USB port to use the on-screen sticks and read telemetry in the same window. **Bench use only. Remove the propellers.**

On Android, connect the board with a USB OTG cable. The app and the Chrome video viewer are in development.

[![ESP32-C5 live video and ESP32-C3 bench controls beside the Air75. Open the full demonstration.](docs/media/demo.webp)](docs/media/demo.mp4)

[Watch the full demonstration](docs/media/demo.mp4) · [View a still](docs/media/demo-poster.jpg)

**Remove the propellers before a bench test.** The clip shows fitted propellers. Secure the drone and remove them before testing.

**Sacá las hélices antes de una prueba en banco.** En el video siguen puestas. Sujetá el dron y retiralas antes de probar.

> [!WARNING]
> **USE AT YOUR OWN RISK.** Experimental software for bench use, provided as is and without warranty of any kind. **Do not fly with this video or this control.** Secure the drone and remove the propellers. You are responsible for your equipment, for the safety of people around you and for the radio rules of your country. The authors accept no liability for damage, injury or loss.
>
> **USALO BAJO TU PROPIO RIESGO.** Software experimental para uso en banco, entregado tal como está y sin garantía de ningún tipo. **No vueles con este video ni con este control.** Sujetá el dron y sacale las hélices. Sos responsable de tu equipo, de la seguridad de las personas a tu alrededor y de cumplir las normas de radio de tu país. Los autores no responden por daños, lesiones ni pérdidas.

## English

An **ESP32-C5** receives the drone’s analog video. A second board handles **ExpressLRS** control. Both use their built-in Wi-Fi radios, so the setup needs neither a dedicated video receiver chip nor a LoRa module.

### Try it without hardware

Download the repository as a ZIP and extract it. With Node.js 20 or newer, run `node web/server.mjs` from the extracted folder. On macOS, you can also open `web/Abrir.command`. If macOS blocks it, run the same Node.js command in Terminal.

[Open the local viewer](http://127.0.0.1:8785/?lang=en) in Chrome or Edge. Choose **Try without a board** to see a test card and explore the channels. **Stop test** returns to the connection screen.

| Air75 on B1 · 320 × 240 | Connection screen |
| --- | --- |
| ![Color picture from the Air75](docs/media/drone-color.jpg) | ![Viewer before connecting](docs/media/start-en.png) |

### Waveshare C5 display

[10 web screenshots](docs/c5-lcd.md#english) · [10 LCD menu options](docs/c5-lcd.md#lcd-menu) · [Install the LCD firmware](video/firmware/lcd/README.md#write-the-ready-program) · [BOOT controls](video/firmware/lcd/README.md#tune-with-boot)

| Receiver settings | Scan and hold a channel |
| --- | --- |
| [![Channel, picture, signal bar and microSD](docs/media/lcd147-control-en.png)](docs/c5-lcd.md#receiver-settings) | [![48 channels during a scan](docs/media/lcd147-scan-en.png)](docs/c5-lcd.md#scan) |

The screenshots use a simulated USB connection. The gallery also shows Video, recording, downloads and picture diagnostics.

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

| Platform | Video | Radio |
| --- | --- | --- |
| Computer, Chrome or Edge | Chrome on a Mac tested with the Air75. Edge unverified | C3 control and C6 monitor experimental · ESP8266 preview |
| Android, Chrome over OTG | WebUSB in development | — |
| [Android app](docs/phone-apps.md) over OTG | Color preview on simulated boards | Control and monitor preview |
| [iPhone app](ios/README.md) | Shared view over Wi-Fi in development | — |

**Working** means observed on hardware. **Experimental** covers a limited hardware test. **Preview** means the test used a simulator. An em dash means the platform does not offer that function.

### What works

| Function | Status | Verified with |
| --- | --- | --- |
| Live NTSC color | Working | XIAO ESP32-C5 and Air75 on R3 in Chrome. [Earlier measurements](docs/video-measurements.md#previous-air75-captures) |
| Automatic channel search | Experimental | C5 and Air75 |
| NTSC, 160 × 240, 240 × 240 and 320 × 240 | Experimental | C5 test card for luma, synthetic color in the browser |
| NTSC color, 320 × 240 on v30 | Experimental | Air75, C5 and C3 together in Chrome on a Mac |
| Whole signal lines | Preview | Simulated C5 packets in Chromium and WebKit on a Mac. [Desktop viewer](web/README.md#whole-signal-lines) |
| PAL up to 320 × 288 | Preview | Simulated video transmitter |
| Remote channels | Experimental | ESP32-C6FH4 and radio with sticks at rest |
| C6 telemetry | Preview | Simulated radio signals |
| C3, earlier build | Experimental | ESP32-C3 and BETAFPV Air75, arming for 2 s, flight mode and telemetry |
| C3, `DRIVE65` | Experimental | ESP32-C3 and BETAFPV Air75 on a bench. Arming, throttle and disarming. |
| C3, `BENCH65`, and ESP8266 | Preview | Simulated board and drone |
| Android app | Preview | Simulated boards |

### Set up video

1. Attach the U.FL antenna **before powering the C5**. Leave its pins free and use a data cable.
2. Back up the board and [write the supplied receiver image](video/firmware/README.md#write-it-to-the-board) with esptool 5. The image is ready to flash. Building it from source requires ESP-IDF.
3. Start the [local viewer](#try-it-without-hardware). Choose **Connect via USB** and select the C5 port.
4. Use **Find my drone**. Check the band and channel against the transmitter. A match shows the camera picture and the channel. Tap the channel to tune manually.

![Channel selector with the test card](docs/media/channels-en.png)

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

![Bench sticks and telemetry with a simulated C3 and drone](docs/media/control-en.png)

*Controls with a simulated board and drone.* To monitor an existing remote, select **ESP32-C6** instead. The C6 listens without transmitting. [Radio evidence](docs/usb-radio.md#status)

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

The control panel sends stick positions to the C3 over USB. The C3 encodes them as ExpressLRS packets. The panel shows link quality, mode and battery voltage from the return path. Range and transmit power are unspecified.

### Video performance

In a 33-second [usbvideo30 bench session](video/firmware/README.md), the C5 received NTSC color from the Air75 at **320 × 240**, averaging **18 pictures/s and 885 kB/s**. A second board handled control throughout. The average describes this run. Camera-to-screen delay remains unmeasured.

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

[Five Air75 recordings](docs/video-measurements.md) with the same 160 × 120 format. **Refresh** counts valid brightness rows per second divided by picture height. Conditions varied between runs.

| XIAO ESP32-C5, Mac, NTSC, 4 bits | Refresh | USB | Median rows |
| --- | ---: | ---: | ---: |
| Test card, 160 × 120 | 46.6 Hz | 515 kB/s | 106 of 120 |
| Test card, 240 × 180 | 28.3 Hz | 673 kB/s | 160 of 180 |
| Test card, 320 × 240 | 17.1 Hz | 706 kB/s | 169 of 240 |
| Air75, R3, color, 160 × 120 · v14 | 29.3 Hz | 367 kB/s | 94.5 of 120 |
| Air75, R3, color, 160 × 120 · v21 Fast | 58.2 Hz | 732 kB/s | 120 of 120 |

In a 12-second v21 Fast capture, **646 of 651** pictures contained all 120 brightness rows. That works out to **53.8 complete pictures per second** at the USB port. The row-equivalent rate includes repeated rows. These counts do not measure display latency or guarantee full color coverage. [Receiver measurements](video/firmware/README.md) · [How to check a recording](docs/video-measurements.md#check-another-recording)

### Other ways to see analog video

| Device | USD | Picture or display | Screen |
| --- | ---: | --- | --- |
| [XIAO ESP32-C5](https://www.seeedstudio.com/Seeed-Studio-XIAO-ESP32C5-p-6609.html) | 6.90 | 160 × 120 color | Computer |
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

Improve row coverage, validate color on Android hardware, share the picture with an iPhone and validate two boards on one phone.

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

### Credits and licenses

[C5VRX](https://github.com/Twotoz/C5VRX) by Twotoz and contributors provides the video receiver. [c5vrx-groundstation](https://github.com/Ad4mk0/c5vrx-groundstation) by Adam Mikulášek provides the USB video foundation. The radio work builds on [ESP-SDR](https://github.com/ESPARGOS/esp-sdr) by ESPARGOS, [ExpressLRS](https://github.com/ExpressLRS/ExpressLRS) and [villimikko’s receiver](https://github.com/villimikko/esp32-s3-elrs-receiver).

[GPL-3.0](LICENSE) applies to the project. The [notices](NOTICE) and [component licenses](docs/sources.md) list separate terms, including the transmit sequence.

[USB packet format](docs/usb-video.md) · [Rebuild the artwork](tools/draw-mark.mjs)

---

## Español

**Un experimento temprano para volar un dron con placas ESP, desde el navegador y apps nativas, por cable USB u OTG.**

Conectá una ESP32-C5 a la computadora para ver video analógico en vivo en Chrome o Edge. Sumá una ESP32-C3 en otro puerto USB para usar los sticks en pantalla y ver la telemetría en la misma ventana. En Android, conectá la placa por USB OTG. La app y el visor para Chrome están en desarrollo. **Solo para uso en banco. Sacá las hélices.**

[Configurar video](#configurar-video) · [Configurar el control](#configurar-el-control) · [Ver la demostración](docs/media/demo.mp4)

La **ESP32-C5** recibe el video del dron. Una segunda placa se encarga del control **ExpressLRS**. Ambas usan sus propias radios Wi-Fi, sin un chip receptor de video ni un módulo LoRa adicionales.

### Probar sin placa

Descargá el ZIP del repositorio y descomprimilo. Con Node.js 20 o posterior, ejecutá `node web/server.mjs` desde la carpeta extraída. En macOS también podés abrir `web/Abrir.command`. Si macOS no lo abre, usá el mismo comando de Node.js en Terminal.

[Abrí el visor local](http://127.0.0.1:8785/?lang=es) en Chrome o Edge. Elegí **Probar sin placa** para ver una carta de ajuste y explorar los canales. **Detener prueba** vuelve a la pantalla de conexión.

| Señal del Air75 en B1 · 320 × 240 | Pantalla de conexión |
| --- | --- |
| ![Imagen en color del Air75](docs/media/drone-color.jpg) | ![Visor antes de conectar la placa](docs/media/start-es.png) |

### Pantalla C5 de Waveshare

[10 capturas del visor](docs/c5-lcd.md#español) · [10 opciones del menú de la placa](docs/c5-lcd.md#menú-de-la-placa) · [Instalar el firmware de la pantalla](video/firmware/lcd/README.md#grabar-el-programa-listo) · [Controles de BOOT](video/firmware/lcd/README.md#sintonizar-con-boot)

| Ajustes del receptor | Buscar y fijar un canal |
| --- | --- |
| [![Canal, imagen, barra de señal y microSD](docs/media/lcd147-control-es.png)](docs/c5-lcd.md#ajustes-del-receptor) | [![Los 48 canales durante la búsqueda](docs/media/lcd147-scan-es.png)](docs/c5-lcd.md#buscar) |

Las capturas usan una conexión USB simulada. La galería también muestra Video, grabación, descargas y diagnóstico de imagen.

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

| Plataforma | Video | Radio |
| --- | --- | --- |
| PC o Mac | Probado con el Air75 en Chrome en una Mac. Edge sin verificar | Mando C3 y monitor C6 experimentales · ESP8266 en vista previa |
| Android, Chrome por OTG | WebUSB en desarrollo | — |
| [App Android](docs/phone-apps.md#español) por OTG | Vista previa en color con placas simuladas | Vista previa del control y del monitor |
| [App iPhone](ios/README.md) | Imagen compartida por Wi-Fi en desarrollo | — |

**Funciona** indica una prueba en equipo real. **Experimental** indica una prueba limitada en equipo real. **Vista previa** indica una prueba en simulador. Un guion largo indica que la plataforma no ofrece esa función.

### Qué funciona

| Función | Estado | Verificado con |
| --- | --- | --- |
| NTSC en color en vivo | Funciona | XIAO ESP32-C5 y Air75 en R3 en Chrome. [Mediciones anteriores](docs/video-measurements.md#capturas-anteriores-del-air75) |
| Búsqueda automática de canal | Experimental | C5 y Air75 |
| NTSC, 160 × 240, 240 × 240 y 320 × 240 | Experimental | Brillo con carta de ajuste de la C5 y color sintético en el navegador |
| NTSC en color, 320 × 240 con v30 | Experimental | Air75, C5 y C3 juntas en Chrome en una Mac |
| Líneas completas de la señal | Vista previa | Paquetes simulados de la C5 en Chromium y WebKit en una Mac. [Visor de escritorio](web/README.md#líneas-completas-de-la-señal) |
| PAL hasta 320 × 288 | Vista previa | Transmisor de video simulado |
| Canales del mando | Experimental | ESP32-C6FH4 y radio con sticks en reposo |
| Telemetría en la C6 | Vista previa | Señales simuladas |
| C3, versión anterior | Experimental | ESP32-C3 y BETAFPV Air75, armado durante 2 s, modo de vuelo y telemetría |
| C3, `DRIVE65` | Experimental | ESP32-C3 y BETAFPV Air75 en banco. Armado, gas y desarmado. |
| C3, `BENCH65`, y ESP8266 | Vista previa | Placa y dron simulados |
| App de Android | Vista previa | Placas simuladas |

### Configurar video

1. Colocá la antena U.FL **antes de alimentar la C5**. Dejá libres los pines y usá un cable de datos.
2. Hacé una copia de la placa y [grabá el receptor incluido](video/firmware/README.md#grabarlo-en-la-placa) con esptool 5. La imagen está lista para grabar. Para compilarla desde el código necesitás ESP-IDF.
3. Iniciá el [visor local](#probar-sin-placa). Tocá **Conectar por USB** y elegí el puerto de la C5.
4. Tocá **Buscar mi dron**. Compará la banda y el canal con los del transmisor. Al sintonizar vas a ver la imagen de la cámara y el canal. Tocá el canal para elegirlo a mano.

![Selector de canales con la carta de ajuste](docs/media/channels-es.png)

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

![Sticks y telemetría con C3 y dron simulados](docs/media/control-es.png)

*Mando con placa y dron simulados.* Para ver un mando existente, seleccioná **ESP32-C6**. La C6 escucha sin transmitir. [Pruebas de radio](docs/usb-radio.md#estado)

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

El panel manda la posición de los sticks a la C3 por USB. La C3 la codifica en paquetes ExpressLRS. El panel muestra calidad del enlace, modo y voltaje de batería en el retorno. Alcance y potencia de transmisión sin especificar.

### Rendimiento del video

En una [prueba de 33 segundos con usbvideo30](video/firmware/README.md#español), la C5 recibió la señal NTSC en color del Air75 a **320 × 240**, con un promedio de **18 imágenes/s y 885 kB/s**. La C3 mantuvo el control por otro cable USB. La demora entre la cámara y la pantalla sigue sin medirse.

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

[Cinco grabaciones del Air75](docs/video-measurements.md#español) en el mismo formato de 160 × 120. El **refresco** se calcula dividiendo las filas de brillo válidas por segundo por la altura de la imagen. Las condiciones variaron entre pruebas.

| XIAO ESP32-C5, Mac, NTSC, 4 bits | Refresco | USB | Mediana de filas |
| --- | ---: | ---: | ---: |
| Carta de ajuste, 160 × 120 | 46,6 Hz | 515 kB/s | 106 de 120 |
| Carta de ajuste, 240 × 180 | 28,3 Hz | 673 kB/s | 160 de 180 |
| Carta de ajuste, 320 × 240 | 17,1 Hz | 706 kB/s | 169 de 240 |
| Air75, R3, color, 160 × 120 · v14 | 29,3 Hz | 367 kB/s | 94,5 de 120 |
| Air75, R3, color, 160 × 120 · v21 Rápido | 58,2 Hz | 732 kB/s | 120 de 120 |

En una captura de 12 segundos con v21 en modo Rápido llegaron las 120 filas de brillo en **646 de 651** imágenes. Son **53,8 imágenes completas por segundo** en el puerto USB. El cálculo por filas incluye las repetidas. Estos datos no miden la demora de la pantalla ni garantizan que haya color en toda la imagen. [Mediciones del receptor](video/firmware/README.md#español) · [Cómo comprobar una grabación](docs/video-measurements.md#comprobar-otra-grabación)

### Otras formas de ver video analógico

| Equipo | USD | Imagen | Pantalla |
| --- | ---: | --- | --- |
| [XIAO ESP32-C5](https://www.seeedstudio.com/Seeed-Studio-XIAO-ESP32C5-p-6609.html) | 6,90 | 160 × 120 en color | Computadora |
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

Mejorar la cantidad de filas recibidas, validar el color en un teléfono Android, compartir la imagen con un iPhone y validar dos placas en un teléfono.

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

### Créditos y licencias

[C5VRX](https://github.com/Twotoz/C5VRX) de Twotoz y colaboradores aporta el receptor de video. [c5vrx-groundstation](https://github.com/Ad4mk0/c5vrx-groundstation) de Adam Mikulášek aporta la base del video por USB. La radio se apoya en [ESP-SDR](https://github.com/ESPARGOS/esp-sdr) de ESPARGOS, [ExpressLRS](https://github.com/ExpressLRS/ExpressLRS) y [el receptor de villimikko](https://github.com/villimikko/esp32-s3-elrs-receiver).

El proyecto usa [GPL-3.0](LICENSE). Los [avisos](NOTICE) y las [licencias de los componentes](docs/sources.md#español) detallan las condiciones particulares, incluidas las de la secuencia de transmisión.

[Formato de los paquetes USB](docs/usb-video.md#español) · [Regenerar los gráficos](tools/draw-mark.mjs)

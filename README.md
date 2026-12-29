# esp-fpv

**An early experiment towards flying a drone with ESP boards, from the web browser and native apps, over a USB or OTG cable.**

[English](#english) · [Español](#español) · [Set up video](#set-up-video) · [Set up control](#set-up-control)

Plug an ESP32-C5 into your computer to see live analog video in Chrome or Edge. Preview the on-screen sticks for the ESP32-C3 in the same window. **Bench use only. Remove the propellers.**

On Android, connect the board with a USB OTG cable. The app and the video viewer for Chrome are in development.

[![Video from an Air65 received over the air by an ESP32-C5. Open the full demonstration.](docs/media/demo.webp)](docs/media/demo.mp4)

> [!WARNING]
> **USE AT YOUR OWN RISK.** Experimental software for bench use, provided as is and without warranty of any kind. **Do not fly with this video or this control.** Secure the drone and remove the propellers. You are responsible for your equipment, for the safety of people around you and for the radio rules of your country. The authors accept no liability for damage, injury or loss.
>
> **USALO BAJO TU PROPIO RIESGO.** Software experimental para uso en banco, entregado tal como está y sin garantía de ningún tipo. **No vueles con este video ni con este control.** Sujetá el dron y sacale las hélices. Sos responsable de tu equipo, de la seguridad de las personas a tu alrededor y de cumplir las normas de radio de tu país. Los autores no responden por daños, lesiones ni pérdidas.

## English

The ESP chips use their own Wi-Fi radios. The **ESP32-C5** turns a 5.8 GHz analog signal into video. The **ESP32-C3** is the transmitter for 2.4 GHz ExpressLRS control. This takes two USB ports for video and control together, with no separate video receiver or LoRa chip.

Already have a remote? Connect an **ESP32-C6** as a monitor for its sticks and switches. The C6 only listens.

| Color video from an Air65, channel R3 | Start page |
| --- | --- |
| ![Color picture of the camera of a drone](docs/media/drone-color.jpg) | ![Start page of the viewer](docs/media/start-en.png) |

![Radio control panel with two sticks, link quality, flight mode and battery, shown with a simulated board](docs/media/control-en.png)

*Radio control panel, simulated board.*

### What works

| Function | Status | Verified with |
| --- | --- | --- |
| Live color video in Chrome, NTSC, 160 × 120 | Working | XIAO ESP32-C5 and BETAFPV Air65 on R3 |
| 240 × 180 and 320 × 240 in grayscale | Experimental | C5 test picture |
| PAL up to 320 × 288 | Preview | Simulated transmitter |
| Remote channels | Experimental | ESP32-C6FH4 and LiteRadio 3 with sticks at rest |
| Telemetry on the C6 | Preview | Simulated signals |
| C3 and ESP8266 control sessions | Preview | Simulated board and drone |

**Working** means observed on hardware. **Experimental** covers a limited hardware test. **Preview** means the test used a simulator. [Radio test details](docs/usb-radio.md#status)

**Video** includes 48 channels in bands R, A, B, E, F and L. The automatic search is experimental. Check the channel against the transmitter. Take photos, record clips or adjust the picture locally. [Object detection](web/README.md) needs a separate model build.

**Control** provides two sticks, Angle and Horizon modes, link quality, flight mode and battery voltage. The web panel stays disarmed. The bench session ends 0.28 seconds after the last command. Radio range and transmit power are unspecified.

### Set up video

1. Attach the 5.8 GHz antenna to the ESP32-C5, then connect the board over USB.
2. Write the [receiver program](video/firmware/README.md) to the board.
3. Run `node web/server.mjs` with Node 20 or newer and open [the viewer](http://127.0.0.1:8785/?lang=en) in Chrome or Edge. On macOS you can open `web/Abrir.command` instead.
4. Press **Connect via USB**, choose the board and press **Find my drone**.

**Try without a board** opens the viewer with a simulated test card.

![Channel selector over the simulated test card](docs/media/channels-en.png)

### Set up control

1. Remove the propellers, secure the drone and switch its own remote control off.
2. Write the [radio program](docs/usb-radio.md#firmware) to an ESP32-C3 or ESP8266 and connect the board over USB.
3. Open [Radio](http://127.0.0.1:8785/?radio=c3&lang=en) in the viewer, choose the board and press **Connect**.
4. The first time, press **Link** and enter the ExpressLRS phrase of your drone.
5. Confirm the bench conditions and press **Start disarmed**. **Stop** ends the transmission.

### Video performance

Each rate counts **received rows per second divided by picture height**. A picture can contain rows from different instants.

| Source on XIAO ESP32-C5, USB to Mac, 4 bits per pixel | Size | Rate | Median rows per picture |
| --- | --- | ---: | ---: |
| Board test picture | 160 × 120 | 46.6 Hz | 106 of 120 |
| Board test picture | 240 × 180 | 28.3 Hz | 160 of 180 |
| Board test picture | 320 × 240 | 17.1 Hz | 169 of 240 |
| Air65, NTSC, R3, color | 160 × 120 | 29.3 Hz | 94 of 120 |

The Air65 capture contained 3 complete pictures out of 268. Camera-to-screen delay is not specified.

### Components

| Folder | Content | Status |
| --- | --- | --- |
| [`video/firmware`](video/firmware/README.md) | Receiver program for the ESP32-C5, based on [C5VRX](https://github.com/Twotoz/C5VRX) | Working |
| [`web`](web/README.md) | Viewer and radio panel | [By function](#what-works) |
| [`radio/firmware`](docs/control.md) | Control and telemetry on an ESP32-C3 | Preview |
| [`radio/esp8266`](radio/esp8266/README.md) | Control on an ESP8266 | Preview |
| [`radio/c6`](radio/c6/README.md) | Monitor on an ESP32-C6 | Experimental |
| [`android`](docs/phone-apps.md) | Android app for video and radio | Preview |

### Safety

Use it at your own risk, on the bench, with the drone secured and the propellers removed. See the [Betaflight safety guide](https://betaflight.com/docs/wiki/guides/current/Safety).

### Build and test

| Component | Command from the repository root |
| --- | --- |
| Receiver program | `./video/firmware/build.sh` and `./video/firmware/test.sh` |
| Viewer | `node --test web/tests/*.test.mjs` |
| Radio | `./radio/test.sh` |
| Android | `./android/build.sh` |

[USB packet format](docs/usb-video.md) · [Sources and licenses](docs/sources.md)

---

## Español

**Un experimento temprano para volar un dron con placas ESP, desde el navegador y apps nativas, por cable USB u OTG.**

Conectá una ESP32-C5 a la computadora para ver video analógico en vivo en Chrome o Edge. En la misma ventana tenés una vista previa de los sticks para la ESP32-C3. **Solo para uso en banco. Sacá las hélices.**

En Android, conectá la placa con un cable USB OTG. La app y el visor de video para Chrome están en desarrollo.

[Configurar video](#configurar-video) · [Configurar el control](#configurar-el-control) · [Ver la demostración](docs/media/demo.mp4)

Las placas usan sus propias radios Wi-Fi. La **ESP32-C5** convierte la señal analógica de 5,8 GHz en video. La **ESP32-C3** es el transmisor para el control ExpressLRS a 2,4 GHz. Con dos puertos USB podés usar video y control a la vez, sin un receptor de video ni un chip LoRa adicionales.

¿Ya tenés un mando? Conectá una **ESP32-C6** como monitor de sus sticks y llaves. La C6 solo escucha.

| Video en color de un Air65, canal R3 | Pantalla de inicio |
| --- | --- |
| ![Imagen en color de la cámara de un dron](docs/media/drone-color.jpg) | ![Pantalla de inicio del visor](docs/media/start-es.png) |

![Panel de control por radio con dos sticks, calidad del enlace, modo de vuelo y batería, con una placa simulada](docs/media/control-es.png)

*Panel de control por radio, placa simulada.*

### Qué funciona

| Función | Estado | Verificado con |
| --- | --- | --- |
| Video en color en Chrome, NTSC, 160 × 120 | Funciona | XIAO ESP32-C5 y BETAFPV Air65 en R3 |
| 240 × 180 y 320 × 240 en gris | Experimental | Carta de ajuste de la C5 |
| PAL hasta 320 × 288 | Vista previa | Transmisor simulado |
| Canales del mando | Experimental | ESP32-C6FH4 y LiteRadio 3 con los sticks en reposo |
| Telemetría en la C6 | Vista previa | Señales simuladas |
| Sesiones de control con C3 y ESP8266 | Vista previa | Placa y dron simulados |

**Funciona** indica una prueba en equipo real. **Experimental** indica una prueba limitada en equipo real. **Vista previa** indica una prueba en simulador. [Detalles de las pruebas de radio](docs/usb-radio.md#estado)

**Video** ofrece 48 canales en las bandas R, A, B, E, F y L. La búsqueda automática es experimental. Confirmá el canal con el del transmisor. Podés sacar fotos, grabar clips o ajustar la imagen localmente. La [detección de objetos](web/README.md#español) requiere preparar el modelo.

**Control** ofrece dos sticks, modos Angle y Horizon, calidad de enlace, modo de vuelo y voltaje de batería. El panel web mantiene el dron desarmado. La sesión de banco termina 0,28 segundos después del último comando. Alcance y potencia de transmisión sin especificar.

### Configurar video

1. Poné la antena de 5,8 GHz en la ESP32-C5 y después conectá la placa por USB.
2. Grabá el [programa receptor](video/firmware/README.md#español) en la placa.
3. Ejecutá `node web/server.mjs` con Node 20 o más nuevo y abrí [el visor](http://127.0.0.1:8785/?lang=es) en Chrome o Edge. En Mac también podés abrir `web/Abrir.command`.
4. Tocá **Conectar por USB**, elegí la placa y tocá **Buscar mi dron**.

**Probar sin placa** abre el visor con una carta de ajuste simulada.

![Selector de canales sobre la carta de ajuste simulada](docs/media/channels-es.png)

### Configurar el control

1. Sacale las hélices al dron, sujetalo y apagá su propio control remoto.
2. Grabá el [programa de radio](docs/usb-radio.md#grabar-el-firmware) en una ESP32-C3 o ESP8266 y conectá la placa por USB.
3. Abrí [Radio](http://127.0.0.1:8785/?radio=c3&lang=es) en el visor, elegí la placa y tocá **Conectar**.
4. La primera vez, tocá **Enlazar** y escribí la frase de ExpressLRS de tu dron.
5. Confirmá las condiciones de banco y tocá **Iniciar desarmado**. **Detener** termina la transmisión.

### Rendimiento del video

La frecuencia se calcula **dividiendo las filas recibidas por segundo por la altura de la imagen**. Una imagen puede combinar filas de distintos instantes.

| Fuente en XIAO ESP32-C5, USB a Mac, 4 bits por píxel | Tamaño | Refresco | Mediana de filas por imagen |
| --- | --- | ---: | ---: |
| Carta de ajuste de la placa | 160 × 120 | 46,6 Hz | 106 de 120 |
| Carta de ajuste de la placa | 240 × 180 | 28,3 Hz | 160 de 180 |
| Carta de ajuste de la placa | 320 × 240 | 17,1 Hz | 169 de 240 |
| Air65, NTSC, R3, color | 160 × 120 | 29,3 Hz | 94 de 120 |

La captura del Air65 contiene 3 imágenes completas de 268. Demora de la cámara a la pantalla sin especificar.

### Componentes

| Carpeta | Contenido | Estado |
| --- | --- | --- |
| [`video/firmware`](video/firmware/README.md#español) | Programa receptor para la ESP32-C5, basado en [C5VRX](https://github.com/Twotoz/C5VRX) | Funciona |
| [`web`](web/README.md#español) | Visor y panel de radio | [Por función](#qué-funciona) |
| [`radio/firmware`](docs/control.md#español) | Control y telemetría en una ESP32-C3 | Vista previa |
| [`radio/esp8266`](radio/esp8266/README.md#español) | Control en una ESP8266 | Vista previa |
| [`radio/c6`](radio/c6/README.md#español) | Monitor en una ESP32-C6 | Experimental |
| [`android`](docs/phone-apps.md#español) | App de Android para video y radio | Vista previa |

### Seguridad

Usalo bajo tu propio riesgo, en el banco, con el dron sujeto y sin hélices. Consultá la [guía de seguridad de Betaflight](https://betaflight.com/docs/wiki/guides/current/Safety).

### Compilar y probar

| Componente | Comando desde la raíz del repositorio |
| --- | --- |
| Programa receptor | `./video/firmware/build.sh` y `./video/firmware/test.sh` |
| Visor | `node --test web/tests/*.test.mjs` |
| Radio | `./radio/test.sh` |
| Android | `./android/build.sh` |

[Formato de los paquetes USB](docs/usb-video.md#español) · [Fuentes y licencias](docs/sources.md#español)

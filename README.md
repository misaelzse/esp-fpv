# esp-fpv

FPV with ESP boards and a browser: **video** from the drone and **radio control** to it.

| | Video | Control |
| --- | --- | --- |
| **Radio** | Analog, 5.8 GHz | ExpressLRS, 2.4 GHz, 250 Hz |
| **Board** | ESP32-C5 | ESP32-C3 or ESP8266 to control, ESP32-C6 to monitor |
| **Status** | Working | Experimental, bench use |

![Status: work in progress](https://img.shields.io/badge/status-work_in_progress-ffb84d)
![Video: ESP32-C5, 5.8 GHz](https://img.shields.io/badge/video-ESP32--C5_5.8_GHz-17252f)
![Control: ExpressLRS, 2.4 GHz](https://img.shields.io/badge/control-ExpressLRS_2.4_GHz-17252f)
![Browser: Chrome and Edge](https://img.shields.io/badge/browser-Chrome_%7C_Edge-17252f)

[English](#english) · [Español](#español)

> [!WARNING]
> **USE AT YOUR OWN RISK.** Experimental software for bench use, provided as is and without warranty of any kind. **Do not fly with this video or this control.** Secure the drone and remove the propellers. You are responsible for your equipment, for the safety of people around you and for the radio rules of your country. The authors accept no liability for damage, injury or loss.
>
> **USALO BAJO TU PROPIO RIESGO.** Software experimental para uso en banco, entregado tal como está y sin garantía de ningún tipo. **No vueles con este video ni con este control.** Sujetá el dron y sacale las hélices. Sos responsable de tu equipo, de la seguridad de las personas a tu alrededor y de cumplir las normas de radio de tu país. Los autores no responden por daños, lesiones ni pérdidas.

[![Analog video of a drone in the browser, received by an ESP32-C5](docs/media/demo.webp)](docs/media/demo.mp4)

## English

**Video.** The radio of an ESP32-C5 receives the video of the drone, the chip demodulates it and sends it over USB, and a page in Chrome or Edge shows it. The hardware is one XIAO ESP32-C5 board (USD 6.90) and its antenna.

**Control.** The Wi-Fi radio of an ESP32-C3 or an ESP8266 sends ExpressLRS packets, without a LoRa chip. The same page has the sticks and shows link quality, flight mode and battery. An ESP32-C6 listens to a remote control and its drone and shows both.

Each part works with its own board. Connect two boards to have video and control at the same time.

| Color video from an Air65, channel R3 | Start page |
| --- | --- |
| ![Color picture of the camera of a drone](docs/media/drone-color.jpg) | ![Start page of the viewer](docs/media/start-en.png) |

![Radio control panel with two sticks, link quality, flight mode and battery, shown with a simulated board](docs/media/control-en.png)

*Radio control panel, simulated board.*

### Video

- **48 channels** in bands R, A, B, E, F and L. **Find my drone** scans them and tunes the best match.
- **Color** for NTSC at 160 × 120. Grayscale up to 320 × 240 for NTSC and 320 × 288 for PAL.
- **Photos, recording**, brightness, contrast, palettes and full screen.
- **Object detection** that runs in the browser.
- **Signal meter** with an optional tone to locate the drone.
- **Local**: the page is served from your computer and the video stays there.

### Control

- **Two sticks** and Angle or Horizon mode, by mouse or touch. The page sends disarmed controls only.
- **Telemetry** from the drone: link quality, flight mode and battery voltage.
- **Monitor** on an ESP32-C6: sticks and switches of a remote control and the answers of the drone.
- **Link** with the ExpressLRS binding phrase of your own equipment, stored on the board.
- **Limits on the board**: reduced stick and throttle range, and the radio stops 0.28 seconds after the last command.

### Quick start: video

1. Attach the 5.8 GHz antenna to the ESP32-C5, then connect the board over USB.
2. Write the [receiver program](video/firmware/README.md) to the board.
3. Run `node web/server.mjs` with Node 20 or newer and open [the viewer](http://127.0.0.1:8785/?lang=en) in Chrome or Edge. On macOS you can open `web/Abrir.command` instead.
4. Press **Connect via USB**, choose the board and press **Find my drone**.

**Try without a board** opens the viewer with a simulated test card.

![Channel selector over the simulated test card](docs/media/channels-en.png)

### Quick start: control

1. Remove the propellers, secure the drone and switch its own remote control off.
2. Write the [radio program](docs/usb-radio.md#firmware) to an ESP32-C3 or ESP8266 and connect the board over USB.
3. Open [Radio](http://127.0.0.1:8785/?radio=c3&lang=en) in the viewer, choose the board and press **Connect**.
4. The first time, press **Link** and enter the ExpressLRS phrase of your drone.
5. Confirm the bench conditions and press **Start disarmed**. **Stop** ends the transmission.

### Video performance

Refresh rate = rows received per second ÷ rows of the picture.

| Source | Picture | Refresh rate |
| --- | --- | ---: |
| Test picture of the board | 160 × 120 | 46.6 Hz |
| Test picture of the board | 240 × 180 | 28.3 Hz |
| Test picture of the board | 320 × 240 | 17.1 Hz |
| Air65, NTSC, channel R3, color | 160 × 120 | 29.3 Hz |

Measured on a XIAO ESP32-C5 with a Mac, 4 bits per pixel.

### Components

| Folder | Content | Status |
| --- | --- | --- |
| [`video/firmware`](video/firmware/README.md) | Receiver program for the ESP32-C5, based on [C5VRX](https://github.com/Twotoz/C5VRX) | Working |
| [`web`](web/README.md) | Page for Chrome and Edge: video, control and monitor | Working |
| [`radio/firmware`](docs/control.md) | Control and telemetry on an ESP32-C3 | Experimental |
| [`radio/esp8266`](docs/usb-radio.md) | Control on an ESP8266 | Experimental |
| [`radio/c6`](docs/usb-radio.md) | Monitor on an ESP32-C6 | Experimental |
| [`android`](docs/phone-apps.md) | Android app for video and radio | In development |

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

**Video.** La radio de una ESP32-C5 recibe el video del dron, el chip lo demodula y lo manda por USB, y una página en Chrome o Edge lo muestra. El hardware es una placa XIAO ESP32-C5 (USD 6,90) con su antena.

**Control.** La radio Wi-Fi de una ESP32-C3 o una ESP8266 envía paquetes ExpressLRS, sin chip LoRa. La misma página tiene los sticks y muestra la calidad del enlace, el modo de vuelo y la batería. Una ESP32-C6 escucha un control remoto y su dron y muestra los dos.

Cada parte funciona con su propia placa. Conectá dos placas para tener video y control a la vez.

| Video en color de un Air65, canal R3 | Pantalla de inicio |
| --- | --- |
| ![Imagen en color de la cámara de un dron](docs/media/drone-color.jpg) | ![Pantalla de inicio del visor](docs/media/start-es.png) |

![Panel de control por radio con dos sticks, calidad del enlace, modo de vuelo y batería, con una placa simulada](docs/media/control-es.png)

*Panel de control por radio, placa simulada.*

### Video en el navegador

- **48 canales** en las bandas R, A, B, E, F y L. **Buscar mi dron** los recorre y sintoniza el mejor resultado.
- **Color** en NTSC a 160 × 120. Escala de grises hasta 320 × 240 en NTSC y 320 × 288 en PAL.
- **Fotos, grabación**, brillo, contraste, paletas y pantalla completa.
- **Detección de objetos** dentro del navegador.
- **Medidor de señal** con un tono opcional para localizar el dron.
- **Local**: la página se sirve desde tu computadora y el video queda ahí.

### Control por radio

- **Dos sticks** y modo Angle u Horizon, con mouse o con el dedo. La página envía solo mandos desarmados.
- **Telemetría** del dron: calidad del enlace, modo de vuelo y voltaje de la batería.
- **Monitor** en una ESP32-C6: sticks y llaves de un control remoto y las respuestas del dron.
- **Enlace** con la frase de ExpressLRS de tu propio equipo, guardada en la placa.
- **Límites en la placa**: recorrido reducido de sticks y gas, y la radio se detiene 0,28 segundos después del último comando.

### Inicio rápido: video

1. Poné la antena de 5,8 GHz en la ESP32-C5 y después conectá la placa por USB.
2. Grabá el [programa receptor](video/firmware/README.md#español) en la placa.
3. Ejecutá `node web/server.mjs` con Node 20 o más nuevo y abrí [el visor](http://127.0.0.1:8785/?lang=es) en Chrome o Edge. En Mac también podés abrir `web/Abrir.command`.
4. Tocá **Conectar por USB**, elegí la placa y tocá **Buscar mi dron**.

**Probar sin placa** abre el visor con una carta de ajuste simulada.

![Selector de canales sobre la carta de ajuste simulada](docs/media/channels-es.png)

### Inicio rápido: control

1. Sacale las hélices al dron, sujetalo y apagá su propio control remoto.
2. Grabá el [programa de radio](docs/usb-radio.md#firmware) en una ESP32-C3 o ESP8266 y conectá la placa por USB.
3. Abrí [Radio](http://127.0.0.1:8785/?radio=c3&lang=es) en el visor, elegí la placa y tocá **Conectar**.
4. La primera vez, tocá **Enlazar** y escribí la frase de ExpressLRS de tu dron.
5. Confirmá las condiciones de banco y tocá **Iniciar desarmado**. **Detener** termina la transmisión.

### Rendimiento del video

Frecuencia de refresco = filas recibidas por segundo ÷ filas de la imagen.

| Fuente | Imagen | Refresco |
| --- | --- | ---: |
| Imagen de prueba de la placa | 160 × 120 | 46,6 Hz |
| Imagen de prueba de la placa | 240 × 180 | 28,3 Hz |
| Imagen de prueba de la placa | 320 × 240 | 17,1 Hz |
| Air65, NTSC, canal R3, color | 160 × 120 | 29,3 Hz |

Medido en una XIAO ESP32-C5 con una Mac, 4 bits por píxel.

### Componentes

| Carpeta | Contenido | Estado |
| --- | --- | --- |
| [`video/firmware`](video/firmware/README.md#español) | Programa receptor para la ESP32-C5, basado en [C5VRX](https://github.com/Twotoz/C5VRX) | Funciona |
| [`web`](web/README.md#español) | Página para Chrome y Edge: video, control y monitor | Funciona |
| [`radio/firmware`](docs/control.md) | Control y telemetría en una ESP32-C3 | Experimental |
| [`radio/esp8266`](docs/usb-radio.md) | Control en una ESP8266 | Experimental |
| [`radio/c6`](docs/usb-radio.md) | Monitor en una ESP32-C6 | Experimental |
| [`android`](docs/phone-apps.md) | App de Android para video y radio | En desarrollo |

### Seguridad

Usalo bajo tu propio riesgo, en el banco, con el dron sujeto y sin hélices. Consultá la [guía de seguridad de Betaflight](https://betaflight.com/docs/wiki/guides/current/Safety).

### Compilar y probar

| Componente | Comando desde la raíz del repositorio |
| --- | --- |
| Programa receptor | `./video/firmware/build.sh` y `./video/firmware/test.sh` |
| Visor | `node --test web/tests/*.test.mjs` |
| Radio | `./radio/test.sh` |
| Android | `./android/build.sh` |

[Formato de los paquetes USB](docs/usb-video.md) · [Fuentes y licencias](docs/sources.md)

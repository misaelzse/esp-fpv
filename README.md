# esp-fpv

Analog 5.8 GHz FPV video in the browser, received by a single ESP32-C5.

![Status: work in progress](https://img.shields.io/badge/status-work_in_progress-ffb84d)
![Board: ESP32-C5](https://img.shields.io/badge/board-ESP32--C5-17252f)
![Band: 5.8 GHz](https://img.shields.io/badge/band-5.8_GHz-17252f)
![Browser: Chrome and Edge](https://img.shields.io/badge/browser-Chrome_%7C_Edge-17252f)

[English](#english) · [Español](#español)

> [!WARNING]
> **USE AT YOUR OWN RISK.** Experimental software for bench use, provided as is and without warranty of any kind. **Do not fly with this video.** Secure the drone and remove the propellers. You are responsible for your equipment, for the safety of people around you and for the radio rules of your country. The authors accept no liability for damage, injury or loss.
>
> **USALO BAJO TU PROPIO RIESGO.** Software experimental para uso en banco, entregado tal como está y sin garantía de ningún tipo. **No vueles con este video.** Sujetá el dron y sacale las hélices. Sos responsable de tu equipo, de la seguridad de las personas a tu alrededor y de cumplir las normas de radio de tu país. Los autores no responden por daños, lesiones ni pérdidas.

[![Analog video of a drone in the browser, received by an ESP32-C5](docs/media/demo.webp)](docs/media/demo.mp4)

## English

The radio of an ESP32-C5 receives the video of the drone, the chip demodulates it and sends it over USB, and a page in Chrome or Edge shows it. The hardware is one XIAO ESP32-C5 board (USD 6.90) and its antenna.

| Color video from an Air65, channel R3 | Start page |
| --- | --- |
| ![Color picture of the camera of a drone](docs/media/drone-color.jpg) | ![Start page of the viewer](docs/media/start-en.png) |

### Features

- **48 channels** in bands R, A, B, E, F and L. **Find my drone** scans them and tunes the best match.
- **Color** for NTSC at 160 × 120. Grayscale up to 320 × 240 for NTSC and 320 × 288 for PAL.
- **Photos, recording**, brightness, contrast, palettes and full screen.
- **Object detection** that runs in the browser.
- **Signal meter** with an optional tone to locate the drone.
- **Local**: the page is served from your computer and the video stays there.
- English and Spanish.

### Quick start

1. Attach the 5.8 GHz antenna to the ESP32-C5, then connect the board over USB.
2. Write the [receiver program](video/firmware/README.md) to the board.
3. Run `node web/server.mjs` with Node 20 or newer and open [the viewer](http://127.0.0.1:8785/?lang=en) in Chrome or Edge. On macOS you can open `web/Abrir.command` instead.
4. Press **Connect via USB**, choose the board and press **Find my drone**.

**Try without a board** opens the viewer with a simulated test card.

![Channel selector over the simulated test card](docs/media/channels-en.png)

### Performance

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
| [`web`](web/README.md) | Viewer for Chrome and Edge | Working |
| [`radio`](docs/usb-radio.md) | ExpressLRS at 2.4 GHz: monitor on an ESP32-C6, bench control on an ESP32-C3 or ESP8266 | Experimental |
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

La radio de una ESP32-C5 recibe el video del dron, el chip lo demodula y lo manda por USB, y una página en Chrome o Edge lo muestra. El hardware es una placa XIAO ESP32-C5 (USD 6,90) con su antena.

| Video en color de un Air65, canal R3 | Pantalla de inicio |
| --- | --- |
| ![Imagen en color de la cámara de un dron](docs/media/drone-color.jpg) | ![Pantalla de inicio del visor](docs/media/start-es.png) |

### Funciones

- **48 canales** en las bandas R, A, B, E, F y L. **Buscar mi dron** los recorre y sintoniza el mejor resultado.
- **Color** en NTSC a 160 × 120. Escala de grises hasta 320 × 240 en NTSC y 320 × 288 en PAL.
- **Fotos, grabación**, brillo, contraste, paletas y pantalla completa.
- **Detección de objetos** dentro del navegador.
- **Medidor de señal** con un tono opcional para localizar el dron.
- **Local**: la página se sirve desde tu computadora y el video queda ahí.
- Inglés y español.

### Inicio rápido

1. Poné la antena de 5,8 GHz en la ESP32-C5 y después conectá la placa por USB.
2. Grabá el [programa receptor](video/firmware/README.md#español) en la placa.
3. Ejecutá `node web/server.mjs` con Node 20 o más nuevo y abrí [el visor](http://127.0.0.1:8785/?lang=es) en Chrome o Edge. En Mac también podés abrir `web/Abrir.command`.
4. Tocá **Conectar por USB**, elegí la placa y tocá **Buscar mi dron**.

**Probar sin placa** abre el visor con una carta de ajuste simulada.

![Selector de canales sobre la carta de ajuste simulada](docs/media/channels-es.png)

### Rendimiento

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
| [`web`](web/README.md#español) | Visor para Chrome y Edge | Funciona |
| [`radio`](docs/usb-radio.md) | ExpressLRS en 2,4 GHz: monitor en una ESP32-C6, mando de banco en una ESP32-C3 o ESP8266 | Experimental |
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

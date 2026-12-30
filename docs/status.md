# Status of each part

[English](#english) · [Español](#español) · [Back to esp-fpv](../README.md)

## English

### By platform

| Platform | Video | Radio |
| --- | --- | --- |
| Computer, Chrome or Edge | Chrome on a Mac with the Air75 | C3 control and C6 monitor experimental · ESP8266 preview |
| Android, Chrome over OTG | WebUSB in development | — |
| [Android app](phone-apps.md) over OTG | Color preview on simulated boards | Control and monitor preview |
| [iPhone app](../ios/README.md) | Shared view over Wi-Fi in development | — |

**Working** means observed on hardware. **Experimental** covers a limited hardware test. **Preview** means the test used a simulator. An em dash means the platform does not offer that function.

### By function

| Function | Status | Verified with |
| --- | --- | --- |
| Live NTSC color | Working | XIAO ESP32-C5 and Air75 on R3 in Chrome. [Earlier measurements](video-measurements.md#previous-air75-captures) |
| Automatic channel search | Experimental | C5 and Air75 |
| NTSC, 160 × 240, 240 × 240 and 320 × 240 | Experimental | C5 test card for luma, synthetic color in the browser |
| NTSC color, 320 × 240 on v30 | Experimental | Air75, C5 and C3 together in Chrome on a Mac |
| Whole signal lines | Preview | Simulated C5 packets in Chromium and WebKit on a Mac. [Desktop viewer](../web/README.md#whole-signal-lines) |
| PAL up to 320 × 288 | Preview | Simulated video transmitter |
| Remote channels | Experimental | ESP32-C6FH4 and radio with sticks at rest |
| C6 telemetry | Preview | Simulated radio signals |
| C3, earlier build | Experimental | ESP32-C3 and BETAFPV Air75, arming for 2 s, flight mode and telemetry |
| C3, `DRIVE65` | Experimental | ESP32-C3 and BETAFPV Air75 on a bench. Arming, throttle and disarming. |
| C3, `BENCH65`, and ESP8266 | Preview | Simulated board and drone |
| Android app | Preview | Simulated boards |

The delay from the camera to the screen, the range and the transmit power have no published measurement.

## Español

### Por plataforma

| Plataforma | Video | Radio |
| --- | --- | --- |
| PC o Mac | Chrome en una Mac con el Air75 | Mando C3 y monitor C6 experimentales · ESP8266 en vista previa |
| Android, Chrome por OTG | WebUSB en desarrollo | — |
| [App Android](phone-apps.md#español) por OTG | Vista previa en color con placas simuladas | Vista previa del control y del monitor |
| [App iPhone](../ios/README.md) | Imagen compartida por Wi-Fi en desarrollo | — |

**Funciona** indica una prueba en equipo real. **Experimental** indica una prueba limitada en equipo real. **Vista previa** indica una prueba en simulador. Un guion largo indica que la plataforma no ofrece esa función.

### Por función

| Función | Estado | Verificado con |
| --- | --- | --- |
| NTSC en color en vivo | Funciona | XIAO ESP32-C5 y Air75 en R3 en Chrome. [Mediciones anteriores](video-measurements.md#capturas-anteriores-del-air75) |
| Búsqueda automática de canal | Experimental | C5 y Air75 |
| NTSC, 160 × 240, 240 × 240 y 320 × 240 | Experimental | Brillo con carta de ajuste de la C5 y color sintético en el navegador |
| NTSC en color, 320 × 240 con v30 | Experimental | Air75, C5 y C3 juntas en Chrome en una Mac |
| Líneas completas de la señal | Vista previa | Paquetes simulados de la C5 en Chromium y WebKit en una Mac. [Visor de escritorio](../web/README.md#líneas-completas-de-la-señal) |
| PAL hasta 320 × 288 | Vista previa | Transmisor de video simulado |
| Canales del mando | Experimental | ESP32-C6FH4 y radio con sticks en reposo |
| Telemetría en la C6 | Vista previa | Señales simuladas |
| C3, versión anterior | Experimental | ESP32-C3 y BETAFPV Air75, armado durante 2 s, modo de vuelo y telemetría |
| C3, `DRIVE65` | Experimental | ESP32-C3 y BETAFPV Air75 en banco. Armado, gas y desarmado. |
| C3, `BENCH65`, y ESP8266 | Vista previa | Placa y dron simulados |
| App de Android | Vista previa | Placas simuladas |

La demora entre la cámara y la pantalla, el alcance y la potencia de transmisión no tienen una medición publicada.

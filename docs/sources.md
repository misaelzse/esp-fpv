# Sources and licenses

[English](#english) · [Español](#español)

## English

The projects that esp-fpv builds on, the parts it uses from each one, and related projects.

### Used in this repository

| Project | Used for | Where | License |
| --- | --- | --- | --- |
| [C5VRX](https://github.com/Twotoz/C5VRX) by Twotoz and contributors | Receiver: radio, demodulation, frequency control, analog output, keys | `video/firmware` | GPL-3.0-only |
| [c5vrx-groundstation](https://github.com/Ad4mk0/c5vrx-groundstation) by Adam Mikulášek | Base of the video over USB, packet format for brightness, sample recording | `video/firmware`, `web` | MIT |
| [ESP-IDF](https://github.com/espressif/esp-idf) by Espressif | System and radio libraries | `video/firmware/image`, `radio` | [Espressif notices](https://docs.espressif.com/projects/esp-idf/en/latest/esp32c5/COPYRIGHT.html) |
| [TensorFlow.js and COCO-SSD](https://github.com/tensorflow/tfjs-models/tree/master/coco-ssd) by Google | Object detection | `web/object-worker.js` | Apache-2.0 |
| [Chelsea the cat](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.chelsea) by Stefan van der Walt | Reference photo for the detection | `web/objects.stream` | CC0 |
| [ESP-SDR](https://github.com/ESPARGOS/esp-sdr) by ESPARGOS | Radio samples on the ESP32-C3 and ESP32-C6 | `radio/firmware`, `radio/c6` | GPL-3.0-or-later |
| [ExpressLRS](https://github.com/ExpressLRS/ExpressLRS) | Packet layout, hop sequence and checksum of the radio link | `radio` | GPL-3.0 |
| [c3-elrs-rx](https://github.com/misaelzse/c3-elrs-rx) | Link rules of the ExpressLRS receiver | `radio` | GPL-3.0 |
| [esp32-s3-elrs-receiver](https://github.com/villimikko/esp32-s3-elrs-receiver) by villimikko | LoRa decoder and sampling on the ESP8266 | `radio/esp8266` | GPL-3.0-or-later |
| [ESP-AnalogRadio](https://github.com/kaboom748/ESP-AnalogRadio) by kaboom748 | Radio registers of the ESP8266 | `radio/esp8266` | GPL-3.0 |
| [ESP8266_2.4GHz_SSB_TRX](https://github.com/SP8ESA/ESP8266_2.4GHz_SSB_TRX) by SP8ESA | Radio registers of the ESP8266 | `radio/esp8266` | MIT |
| [ChiplessLRS](https://github.com/HoarderSam/ChiplessLRS) by HoarderSam | First port to the ESP32-C3 and the way to send LoRa | `radio/firmware/src/lora_send.h` | GPL-3.0 |
| [esp32-iq-tx](https://github.com/whstudio123/esp32-iq-tx) by whstudio123 | Frequency register of the tone generator | `radio/firmware/src/lora_send.h` | GPL-3.0-or-later |
| [Gradle](https://github.com/gradle/gradle) | Build of the Android app | `android` | Apache-2.0 |
| [usb-serial-for-android](https://github.com/mik3y/usb-serial-for-android) | Register values of the CH340 | `android` | MIT |
| [Betaflight](https://github.com/betaflight/betaflight) | Arm switch, flight modes and status messages | `radio` | GPL-3.0 |
| [esp-dsp](https://github.com/espressif/esp-dsp) | Added to the ESP32-C3 and ESP32-C6 images by the build | `radio` | Apache-2.0 |
| [Arduino core](https://github.com/esp8266/Arduino) | Added to the ESP8266 image by the build | `radio/esp8266` | LGPL-2.1-or-later |

### License texts

| Part | License | Notices |
| --- | --- | --- |
| `video/firmware` | [GPL-3.0-only](../video/firmware/LICENSE) | [NOTICE](../video/firmware/NOTICE) |
| `radio` | [GPL-3.0](../radio/LICENSE), some files or later | [Radio](../radio/NOTICE), [receiver](../radio/esp8266/NOTICE.receiver), [villimikko](../radio/esp8266/NOTICE.villimikko) |
| Third-party parts of `web` | [MIT, c5vrx-groundstation](../web/LICENSE-groundstation.txt) | [Apache-2.0, model and photo](../web/NOTICE-model.txt) |

### Related projects

[`tools/fetch_references.sh`](../tools/fetch_references.sh) downloads them to `reference/`, each at the commit listed in [`references.txt`](../tools/references.txt). The descriptions come from the documentation of each project.

| Project | Receiver | Description | License |
| --- | --- | --- | --- |
| [ESP-VRX](https://github.com/Iamethan1755/ESP-VRX) | ESP32-C5 and ESP32-S3 | Color video in the browser of a phone over Wi-Fi | GPL-3.0 |
| [FPV_Intercept](https://github.com/skickar/FPV_Intercept) | ESP32-C5 | Grayscale video on the screen of the board | GPL-3.0 |
| [FPVBox](https://github.com/ItsRebaseTime/FPVBox) | ESP32-C5 and ESP32-P4 | USB camera and ExpressLRS transmitter, in development | GPL-3.0 |
| [widscan58-android](https://github.com/Krhomv/widscan58-android) | ESP32-C5 | Android app that shows the channels in use | GPL-3.0 |
| [fpvDROID](https://github.com/Auburn/fpvDROID) | RTL8812BU adapter | Analog and HDZero video on Android, Windows, Linux and macOS | GPL-2.0 |
| [wifi-sdr](https://github.com/snokvist/wifi-sdr) | RTL8812BU adapter | Radio samples from Wi-Fi adapters, used by fpvDROID | GPL-2.0-only |
| [fpvDROID-windows](https://github.com/YanpengGuo/fpvDROID-windows) | RTL8812BU adapter | Native Windows version | GPL-2.0 |
| [fpvDROID-desktop](https://github.com/alazcelik/fpvDROID-desktop) | RTL8812BU adapter | Linux and Windows version | GPL-2.0 |
| [fpvDROID-CN](https://github.com/iicefly/fpvDROID-CN) | RTL8812BU adapter | Chinese version for Android, web and desktop | GPL-2.0 |
| [fpvdroid-macos-docker](https://github.com/pjsig30/fpvdroid-macos-docker) | RTL8812BU adapter | Web version for macOS with Docker, and an ExpressLRS monitor | GPL-2.0 |
| [Piroman1200/fpvDROID](https://github.com/Piroman1200/fpvDROID) | RTL8812BU adapter | Fork with its own picture processing | GPL-2.0 |
| [fpvDROID-DroneTech](https://github.com/Drone-TechUK/fpvDROID-DroneTech) | RTL8812BU adapter | Fork with a web version and Meta Quest | GPL-2.0 |
| [devilcg/fpvDROID](https://github.com/devilcg/fpvDROID) | RTL8812BU adapter | Fork with output to goggles | GPL-2.0 |
| [apoorv1in/fpvDROID](https://github.com/apoorv1in/fpvDROID) | RTL8812BU adapter | Fork with fpvOS air units. **Transmits** | GPL-2.0 |
| [fpvMONITOR](https://github.com/L1cardo/fpvMONITOR) | RTL8812BU adapter | HarmonyOS version | GPL-2.0 |
| [analog-fpv-stick](https://github.com/TijnVennink/analog-fpv-stick) | RTL8812BU adapter | Viewer and recorder for laptops | Unlicense, and GPL-2.0 for `src/` and `patches/` |

**Do not mix GPL-2.0-only code, such as wifi-sdr, with GPL-3.0 code in one published program.** The two licenses are not compatible. The programs in `video/firmware` and `radio` are under GPL-3.0.

---

## Español

Los proyectos en los que se basa esp-fpv, las partes que usa de cada uno y proyectos relacionados.

### Usados en este repositorio

| Proyecto | Para qué se usa | Dónde | Licencia |
| --- | --- | --- | --- |
| [C5VRX](https://github.com/Twotoz/C5VRX), de Twotoz y colaboradores | Receptor: radio, demodulación, control de frecuencia, salida analógica, teclas | `video/firmware` | GPL-3.0-only |
| [c5vrx-groundstation](https://github.com/Ad4mk0/c5vrx-groundstation), de Adam Mikulášek | Base del video por USB, formato de los paquetes de brillo, grabación de muestra | `video/firmware`, `web` | MIT |
| [ESP-IDF](https://github.com/espressif/esp-idf), de Espressif | Sistema y bibliotecas de radio | `video/firmware/image`, `radio` | [Avisos de Espressif](https://docs.espressif.com/projects/esp-idf/en/latest/esp32c5/COPYRIGHT.html) |
| [TensorFlow.js y COCO-SSD](https://github.com/tensorflow/tfjs-models/tree/master/coco-ssd), de Google | Detección de objetos | `web/object-worker.js` | Apache-2.0 |
| [La gata Chelsea](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.chelsea), de Stefan van der Walt | Foto de referencia para la detección | `web/objects.stream` | CC0 |
| [ESP-SDR](https://github.com/ESPARGOS/esp-sdr), de ESPARGOS | Muestras de radio en la ESP32-C3 y la ESP32-C6 | `radio/firmware`, `radio/c6` | GPL-3.0-or-later |
| [ExpressLRS](https://github.com/ExpressLRS/ExpressLRS) | Formato de los paquetes, secuencia de saltos y suma de control del enlace de radio | `radio` | GPL-3.0 |
| [c3-elrs-rx](https://github.com/misaelzse/c3-elrs-rx) | Reglas de enlace del receptor ExpressLRS | `radio` | GPL-3.0 |
| [esp32-s3-elrs-receiver](https://github.com/villimikko/esp32-s3-elrs-receiver), de villimikko | Decodificador LoRa y muestreo en la ESP8266 | `radio/esp8266` | GPL-3.0-or-later |
| [ESP-AnalogRadio](https://github.com/kaboom748/ESP-AnalogRadio), de kaboom748 | Registros de radio de la ESP8266 | `radio/esp8266` | GPL-3.0 |
| [ESP8266_2.4GHz_SSB_TRX](https://github.com/SP8ESA/ESP8266_2.4GHz_SSB_TRX), de SP8ESA | Registros de radio de la ESP8266 | `radio/esp8266` | MIT |
| [ChiplessLRS](https://github.com/HoarderSam/ChiplessLRS), de HoarderSam | Primera versión para la ESP32-C3 y forma de transmitir LoRa | `radio/firmware/src/lora_send.h` | GPL-3.0 |
| [esp32-iq-tx](https://github.com/whstudio123/esp32-iq-tx), de whstudio123 | Registro de frecuencia del generador de tono | `radio/firmware/src/lora_send.h` | GPL-3.0-or-later |
| [Gradle](https://github.com/gradle/gradle) | Compilación de la app de Android | `android` | Apache-2.0 |
| [usb-serial-for-android](https://github.com/mik3y/usb-serial-for-android) | Valores de registro del CH340 | `android` | MIT |
| [Betaflight](https://github.com/betaflight/betaflight) | Llave de armado, modos de vuelo y mensajes de estado | `radio` | GPL-3.0 |
| [esp-dsp](https://github.com/espressif/esp-dsp) | La compilación la agrega a las imágenes de la ESP32-C3 y la ESP32-C6 | `radio` | Apache-2.0 |
| [Arduino core](https://github.com/esp8266/Arduino) | La compilación lo agrega a la imagen de la ESP8266 | `radio/esp8266` | LGPL-2.1-or-later |

### Textos de las licencias

| Parte | Licencia | Avisos |
| --- | --- | --- |
| `video/firmware` | [GPL-3.0-only](../video/firmware/LICENSE) | [NOTICE](../video/firmware/NOTICE) |
| `radio` | [GPL-3.0](../radio/LICENSE), algunos archivos o posterior | [Radio](../radio/NOTICE), [receptor](../radio/esp8266/NOTICE.receiver), [villimikko](../radio/esp8266/NOTICE.villimikko) |
| Partes de terceros en `web` | [MIT, c5vrx-groundstation](../web/LICENSE-groundstation.txt) | [Apache-2.0, modelo y foto](../web/NOTICE-model.txt) |

### Proyectos relacionados

[`tools/fetch_references.sh`](../tools/fetch_references.sh) los descarga en `reference/`, cada uno en el commit que figura en [`references.txt`](../tools/references.txt). Las descripciones salen de la documentación de cada proyecto.

| Proyecto | Receptor | Descripción | Licencia |
| --- | --- | --- | --- |
| [ESP-VRX](https://github.com/Iamethan1755/ESP-VRX) | ESP32-C5 y ESP32-S3 | Video en color en el navegador de un teléfono por Wi-Fi | GPL-3.0 |
| [FPV_Intercept](https://github.com/skickar/FPV_Intercept) | ESP32-C5 | Video en escala de grises en la pantalla de la placa | GPL-3.0 |
| [FPVBox](https://github.com/ItsRebaseTime/FPVBox) | ESP32-C5 y ESP32-P4 | Cámara USB y transmisor ExpressLRS, en desarrollo | GPL-3.0 |
| [widscan58-android](https://github.com/Krhomv/widscan58-android) | ESP32-C5 | App de Android que muestra los canales en uso | GPL-3.0 |
| [fpvDROID](https://github.com/Auburn/fpvDROID) | Adaptador RTL8812BU | Video analógico y HDZero en Android, Windows, Linux y macOS | GPL-2.0 |
| [wifi-sdr](https://github.com/snokvist/wifi-sdr) | Adaptador RTL8812BU | Muestras de radio de adaptadores Wi-Fi, usadas por fpvDROID | GPL-2.0-only |
| [fpvDROID-windows](https://github.com/YanpengGuo/fpvDROID-windows) | Adaptador RTL8812BU | Versión nativa para Windows | GPL-2.0 |
| [fpvDROID-desktop](https://github.com/alazcelik/fpvDROID-desktop) | Adaptador RTL8812BU | Versión para Linux y Windows | GPL-2.0 |
| [fpvDROID-CN](https://github.com/iicefly/fpvDROID-CN) | Adaptador RTL8812BU | Versión en chino para Android, web y escritorio | GPL-2.0 |
| [fpvdroid-macos-docker](https://github.com/pjsig30/fpvdroid-macos-docker) | Adaptador RTL8812BU | Versión web para macOS con Docker, y un monitor de ExpressLRS | GPL-2.0 |
| [Piroman1200/fpvDROID](https://github.com/Piroman1200/fpvDROID) | Adaptador RTL8812BU | Variante con su propio procesamiento de imagen | GPL-2.0 |
| [fpvDROID-DroneTech](https://github.com/Drone-TechUK/fpvDROID-DroneTech) | Adaptador RTL8812BU | Variante con versión web y Meta Quest | GPL-2.0 |
| [devilcg/fpvDROID](https://github.com/devilcg/fpvDROID) | Adaptador RTL8812BU | Variante con salida a gafas | GPL-2.0 |
| [apoorv1in/fpvDROID](https://github.com/apoorv1in/fpvDROID) | Adaptador RTL8812BU | Variante para unidades de aire fpvOS. **Transmite** | GPL-2.0 |
| [fpvMONITOR](https://github.com/L1cardo/fpvMONITOR) | Adaptador RTL8812BU | Versión para HarmonyOS | GPL-2.0 |
| [analog-fpv-stick](https://github.com/TijnVennink/analog-fpv-stick) | Adaptador RTL8812BU | Visor y grabador para notebooks | Unlicense, y GPL-2.0 para `src/` y `patches/` |

**No mezcles código GPL-2.0-only, como el de wifi-sdr, con código GPL-3.0 en un mismo programa publicado.** Las dos licencias no son compatibles. Los programas de `video/firmware` y `radio` están bajo GPL-3.0.

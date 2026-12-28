# ESP32-C6 radio monitor

Shows the ExpressLRS link between a remote control and a drone: sticks, switches and the telemetry that the drone returns.

**Experimental** · [English](#english) · [Español](#español)

## English

The ESP32-C6 listens on 2.4 GHz to a LiteRadio 3 and the replies of an Air65, and sends the readings over USB. It does not control the drone and has no cable to it.

### Board

ESP32-C6 with native USB and 4 MiB of flash. [Back up the board and write the image](../../docs/usb-radio.md#firmware), then [link it](../../docs/usb-radio.md#link) with the ELRS phrase of the remote control.

The program contains no transmit functions. Espressif's radio library calibrates the radio at the start and can use the transmitter of the chip for it. Video at 5.8 GHz needs an ESP32-C5.

### Status

| Function | State | Verified with |
| --- | --- | --- |
| Channels of the remote control | [Experimental](../../docs/usb-radio.md#status) | ESP32-C6FH4 and LiteRadio 3, sticks at rest |
| Quality, mode, voltage and replies of the drone | [Preview](../../docs/usb-radio.md#status) | Simulated radio signals |

### Use

1. Connect the C6 with a USB data cable. Open the [monitor](http://127.0.0.1:8785/?lang=en&radio=c6) in desktop Chrome or Edge, press **Connect ESP32-C6** and choose its port. `node web/server.mjs --open --radio` starts the page on macOS. On Android use the [app](../../docs/phone-apps.md).
2. Turn the LiteRadio on, with the arm switch off and the throttle low. Move the right stick and the two three-position switches. Facing the sticks, SB (AUX2) is on the left and SC (AUX3) on the right.
3. For the replies, remove the propellers and the flight battery of the drone. Keep its video antenna attached, the arm switch off and the throttle low, and give the drone airflow. Power it over USB for about 20 seconds, then disconnect it.
4. **Disconnect** releases the port. Each session ends after 10 minutes.

For bench use. See the [Betaflight safety guide](https://betaflight.com/docs/wiki/guides/current/Safety).

### Readings

| Reading | Meaning |
| --- | --- |
| Sticks and switches | Channels of the remote control in µs. They expire after 0.45 seconds |
| Quality | Link quality reported by the receiver of the drone |
| 1:64 | [Telemetry ratio](https://www.expresslrs.org/info/telem-bandwidth/) set in the remote control. At 250 Hz, 1:64 gives one reply slot every 256 ms |
| Mode and voltage | Last values sent by the drone, with their age. A dash means no current value. 0 V is a valid reading |
| RC | Readings of the remote control |
| Replies | Return packets with a valid type and checksum in their expected slot |
| CRSF | Complete telemetry frames with a valid second checksum |

The chart shows the last eight seconds.

### Measurements

ESP32-C6FH4 revision 0.2, 4 MiB, LiteRadio 3 at 250 Hz with the sticks at rest.

| Measurement | Value |
| --- | ---: |
| Successful captures in the self-test | 128 of 128 |
| Channel readings in 26 seconds | 1,627 |
| Median time between readings | 12 ms |
| Channel readings in 15 seconds, with `tests/board.mjs` | 1,076 |
| First reading in that run | 949 ms |
| SB and SC known in that run | 2,070 ms |

### USB commands

115200 baud, one command per line. The commands of the link profile are in the [radio guide](../../docs/usb-radio.md#usb-interface).

| Command | Answer |
| --- | --- |
| `ID?` | `C6MON 1 ESP32-C6 RX-ONLY ELRS3-250` |
| `TEST` | `TEST` and the result of 64 captures |
| `WATCH 600` | `WATCHING` and readings for 1 to 600 seconds. `ERR profile` without a link profile |
| Any byte while listening | Ends the session with `END` |

| Line | Fields after the time in ms |
| --- | --- |
| `C` | Roll, pitch, throttle, yaw and AUX1 to AUX5 in µs. 0 is an unknown switch |
| `LINK` | Quality in %, RSSI of both antennas, SNR, 1 for the paired model |
| `MODE` | Flight mode |
| `BAT` | Volts × 100, amperes × 100, mAh |
| `ATT` | Pitch, roll and yaw in radians × 10,000 |
| `RX` | None. Another valid reply |
| `STAT`, `END` | Counters, five times a second and at the end |

`LOCK` and `LOST` mark the beginning and the end of the reception.

### Flash layout

| Region | Start | Content |
| --- | --- | --- |
| Bootloader | `0x0000` | ESP32-C6 only |
| Partition table | `0x8000` | 4 MiB layout |
| NVS | `0x9000` | Link profile, not encrypted. Keep copies private |
| PHY | `0xf000` | Radio calibration |
| Reserved | `0x10000` | Up to `0x5ffff`. Not written |
| Monitor | `0x60000` | Program, up to `0x160000` bytes |

Write the images separately. A single joined image overwrites the reserved range.

### Build and test

Requires ESP-IDF 6.2 (built with `25fe69f9`) and a Git checkout of [ESP-SDR](https://github.com/ESPARGOS/esp-sdr) that contains the revision in [upstream-commit.txt](../firmware/upstream-commit.txt). From the repository root:

```sh
. "$HOME/esp/esp-idf/export.sh"
ESP_SDR="$HOME/esp/esp-sdr" ./radio/c6/build.sh
python3 radio/c6/tests/radio.py
node --test web/tests/radio.test.mjs web/tests/profile.test.mjs
```

The build checks the chip, the addresses, the checksums, the memory limits and that the monitor contains no control or transmit functions. `tests/radio.py` runs eleven simulated scenarios: stop, another profile, damaged packets, a remote control without a drone and seven two-way runs with a signal outage.

`tests/board.mjs` reads a connected board for 3 to 35 seconds and prints counters and channel ranges. It needs Node 20, Python 3 and pyserial, and the monitor closed.

```sh
PYTHON=python3 node radio/c6/tests/board.mjs "$PORT" "$USB_SERIAL" 15
```

### Sources

The capture is based on [ESP-SDR](https://github.com/ESPARGOS/esp-sdr/blob/3ab3b65bb62f2d9427ee33c2c3b627427e729294/main/common/ring_capture.c). Photo in the monitor: [BETAFPV LiteRadio 3](https://betafpv.com/products/literadio-3-radio-transmitter). License: [GPL](../LICENSE).

---

## Español

La ESP32-C6 escucha en 2,4 GHz a una LiteRadio 3 y las respuestas de un Air65, y manda las lecturas por USB. No controla el dron y no se conecta a él por cable.

### Placa

ESP32-C6 con USB nativo y 4 MiB de flash. [Guardá una copia de la placa y grabá la imagen](../../docs/usb-radio.md#grabar-el-firmware), y después [enlazala](../../docs/usb-radio.md#enlazar) con la frase ELRS del control remoto.

El programa no contiene funciones de transmisión. La biblioteca de radio de Espressif calibra la radio al iniciar y para eso puede usar el transmisor del chip. El video de 5,8 GHz necesita una ESP32-C5.

### Estado

| Función | Estado | Verificado con |
| --- | --- | --- |
| Canales del control remoto | [Experimental](../../docs/usb-radio.md#estado) | ESP32-C6FH4 y LiteRadio 3, sticks en reposo |
| Calidad, modo, voltaje y respuestas del dron | [Vista previa](../../docs/usb-radio.md#estado) | Señales de radio simuladas |

### Usar

1. Conectá la C6 con un cable USB de datos. Abrí el [monitor](http://127.0.0.1:8785/?lang=es&radio=c6) en Chrome o Edge de escritorio, tocá **Conectar ESP32-C6** y elegí su puerto. `node web/server.mjs --open --radio` abre la página en macOS. En Android usá la [app](../../docs/phone-apps.md#español).
2. Encendé la LiteRadio, con el armado apagado y el gas abajo. Mové el stick derecho y las dos llaves de tres posiciones. Mirando los sticks, SB (AUX2) está a la izquierda y SC (AUX3) a la derecha.
3. Para las respuestas, sacale al dron las hélices y la batería de vuelo. Dejá puesta su antena de video, el armado apagado y el gas abajo, y dale ventilación. Alimentalo por USB durante unos 20 segundos y después desconectalo.
4. **Desconectar** libera el puerto. Cada sesión termina a los 10 minutos.

Para uso en banco. Consultá la [guía de seguridad de Betaflight](https://betaflight.com/docs/wiki/guides/current/Safety).

### Lecturas

| Lectura | Significado |
| --- | --- |
| Sticks y llaves | Canales del control remoto en µs. Vencen a los 0,45 segundos |
| Calidad | Calidad de enlace que informa el receptor del dron |
| 1:64 | [Proporción de telemetría](https://www.expresslrs.org/info/telem-bandwidth/) configurada en el control remoto. A 250 Hz, 1:64 da un turno de respuesta cada 256 ms |
| Modo y voltaje | Últimos valores que mandó el dron, con su antigüedad. Un guion significa que no hay un valor vigente. 0 V es una lectura válida |
| RC | Lecturas del control remoto |
| Respuestas | Paquetes de retorno con tipo y suma de comprobación válidos en el turno previsto |
| CRSF | Tramas completas de telemetría con la segunda suma de comprobación válida |

El gráfico muestra los últimos ocho segundos.

### Mediciones

ESP32-C6FH4 revisión 0.2, 4 MiB, LiteRadio 3 a 250 Hz con los sticks en reposo.

| Medición | Valor |
| --- | ---: |
| Capturas correctas en la autoprueba | 128 de 128 |
| Lecturas de canales en 26 segundos | 1.627 |
| Tiempo mediano entre lecturas | 12 ms |
| Lecturas de canales en 15 segundos, con `tests/board.mjs` | 1.076 |
| Primera lectura en esa prueba | 949 ms |
| SB y SC conocidas en esa prueba | 2.070 ms |

### Comandos USB

115200 baudios, un comando por línea. Los comandos del perfil de enlace están en la [guía de radio](../../docs/usb-radio.md#interfaz-usb).

| Comando | Respuesta |
| --- | --- |
| `ID?` | `C6MON 1 ESP32-C6 RX-ONLY ELRS3-250` |
| `TEST` | `TEST` y el resultado de 64 capturas |
| `WATCH 600` | `WATCHING` y lecturas durante 1 a 600 segundos. `ERR profile` sin perfil de enlace |
| Cualquier byte durante la escucha | Termina la sesión con `END` |

| Línea | Campos después del tiempo en ms |
| --- | --- |
| `C` | Alabeo, cabeceo, gas, giro y AUX1 a AUX5 en µs. 0 es una llave desconocida |
| `LINK` | Calidad en %, RSSI de las dos antenas, SNR, 1 si es el modelo vinculado |
| `MODE` | Modo de vuelo |
| `BAT` | Voltios × 100, amperios × 100, mAh |
| `ATT` | Cabeceo, alabeo y giro en radianes × 10.000 |
| `RX` | Ninguno. Otra respuesta válida |
| `STAT`, `END` | Contadores, cinco veces por segundo y al final |

`LOCK` y `LOST` marcan el comienzo y el final de la recepción.

### Mapa de la flash

| Zona | Comienzo | Contenido |
| --- | --- | --- |
| Bootloader | `0x0000` | Solo para ESP32-C6 |
| Tabla de particiones | `0x8000` | Mapa de 4 MiB |
| NVS | `0x9000` | Perfil de enlace, sin cifrar. Tené las copias en un lugar privado |
| PHY | `0xf000` | Calibración de la radio |
| Reservado | `0x10000` | Hasta `0x5ffff`. No se graba |
| Monitor | `0x60000` | Programa, hasta `0x160000` bytes |

Grabá las imágenes por separado. Una sola imagen unida pisa el espacio reservado.

### Compilar y probar

Requiere ESP-IDF 6.2 (compilado con `25fe69f9`) y una copia Git de [ESP-SDR](https://github.com/ESPARGOS/esp-sdr) que contenga la revisión de [upstream-commit.txt](../firmware/upstream-commit.txt). Desde la raíz del repositorio:

```sh
. "$HOME/esp/esp-idf/export.sh"
ESP_SDR="$HOME/esp/esp-sdr" ./radio/c6/build.sh
python3 radio/c6/tests/radio.py
node --test web/tests/radio.test.mjs web/tests/profile.test.mjs
```

La compilación comprueba el chip, las direcciones, las sumas, los límites de memoria y que el monitor no contenga funciones de mando ni de transmisión. `tests/radio.py` ejecuta once escenarios simulados: parada, otro perfil, paquetes dañados, un control remoto sin dron y siete ensayos de ida y vuelta con un corte de señal.

`tests/board.mjs` lee una placa conectada durante 3 a 35 segundos y muestra contadores y rangos de los canales. Necesita Node 20, Python 3 y pyserial, y el monitor cerrado.

```sh
PYTHON=python3 node radio/c6/tests/board.mjs "$PORT" "$USB_SERIAL" 15
```

### Fuentes

La captura se basa en [ESP-SDR](https://github.com/ESPARGOS/esp-sdr/blob/3ab3b65bb62f2d9427ee33c2c3b627427e729294/main/common/ring_capture.c). Foto del monitor: [LiteRadio 3 de BETAFPV](https://betafpv.com/products/literadio-3-radio-transmitter). Licencia: [GPL](../LICENSE).

# ESP32-C5 receiver program

Receives analog 5.8 GHz FPV video with the radio of an ESP32-C5 and sends the picture over USB, row by row.

**Work in progress · En desarrollo** · Version `usbvideo21` · [English](#english) · [Español](#español)

## English

The program demodulates the video on the chip, follows its lines and sends each row of the picture as a packet. It is [C5VRX](https://github.com/Twotoz/C5VRX) by Twotoz with video over USB. The [viewer](../../web/README.md) shows the picture, and the [USB protocol](../../docs/usb-video.md) describes the packets.

**For bench use, with the drone secured and the propellers removed. Do not fly with this video.**

### Board

- **Seeed Studio XIAO ESP32-C5** with 8 MB of flash and 8 MB of PSRAM. The image in [`image/`](image) requires the PSRAM.
- **5.8 GHz antenna** for the U.FL connector of the board. No soldering.
- **Leave the pins unconnected.** The program drives several of them.

### Status

| Function | State | Verified with |
| --- | --- | --- |
| NTSC video in color, 160 × 120 | Working | XIAO ESP32-C5 and BETAFPV Air65 |
| NTSC video in grayscale, 240 × 180 | Working | XIAO ESP32-C5 and BETAFPV Air65 |
| NTSC video in grayscale, 320 × 240 | Experimental | XIAO ESP32-C5 and its test picture |
| Automatic size | Experimental | XIAO ESP32-C5 and its test picture |
| Scan of the channels | Experimental | XIAO ESP32-C5 and BETAFPV Air65 |
| PAL video | Preview | Simulated transmitter |
| Board without PSRAM | Preview | Build |

### Write it to the board

1. **Attach the antenna before the board gets power.**
2. Close the viewer and every other program that uses the port. Leave a single board connected.
3. Install esptool 5, go to `video/firmware/image` and check the files.

```sh
python3 -m pip install "esptool>=5"
shasum -a 256 -c SHA256SUMS
```

4. Put the board into its loader: unplug USB, hold **BOOT**, plug USB in and release **BOOT**. Set `PORT` to its port, for example `/dev/cu.usbmodem101` on a Mac or `/dev/ttyACM0` on Linux.
5. Back up the whole flash. Keep the copy private, it can contain passwords.

```sh
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset read-flash 0 ALL "$HOME/c5-backup.bin"
```

6. Repeat step 4 and write the program.

```sh
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset write-flash @flash_args
```

The board is ready about 5 seconds later. Open the [viewer](../../web/README.md) and connect it.

**Keep `--before` and `--after` as shown.** A reset by RTS leaves an ESP32-C5 in its loader, and the default reset of esptool hangs a running receiver until the board loses power. For the same reason, do not use `idf.py flash` or `idf.py monitor`.

### Keys

Single characters over the serial port, without Enter. Uppercase and lowercase differ. The viewer sends the ones it needs.

| Key | Function |
| --- | --- |
| `V` | USB video on or off |
| `P` | Next size: automatic, fast, normal, sharp |
| `p` | Automatic size |
| `B` | 4 or 8 bits per pixel |
| `t` | Test picture made by the board, without a transmitter |
| `@R3` | Channel by name: band R, A, B, E, F or L and a number from 1 to 8 |
| `b`, `c` | Next band, next channel |
| `s` | Scan of the 48 channels, about 10 seconds |
| `T`, `h` | Status, help |
| `K` | Full optimization of the radio (`B` in C5VRX). The video stops meanwhile |
| `` ` `` | Restart into the loader, like step 4 |

`h` lists the other keys, which are those of C5VRX.

While a picture is shown, the flight log of C5VRX waits in memory. That part of the log is lost if the board loses power.

### Sizes

| Size | NTSC | PAL (preview) |
| --- | --- | --- |
| Fast | 160 × 120 | 160 × 144 |
| Normal | 240 × 180 | 240 × 216 |
| Sharp | 320 × 240 | 320 × 288 |

The program starts with the automatic size and 4 bits per pixel. **The automatic size moves to 240 × 180, which is grayscale. The fast size gives color.** Color needs NTSC and 4 bits per pixel, and comes with every fourth row.

A picture of the normal size takes its rows from two video fields, one of the sharp size from three. Fast movement can show a comb of neighboring rows.

### Measured values

Refresh rate = rows received per second ÷ rows of the picture. A row that arrives twice counts twice. A picture is complete when all its rows arrived. The first and the last picture of a recording are cut and do not count.

Test picture of the board, NTSC, grayscale, on a XIAO ESP32-C5 connected to a Mac, 7 seconds per size:

| Picture | Bits per pixel | Refresh rate | Complete pictures | Data |
| --- | ---: | ---: | ---: | ---: |
| 160 × 120 | 4 | 59.9 Hz | 416 of 416 | 662 kB/s |
| 240 × 180 | 4 | 30.0 Hz | 207 of 207 | 712 kB/s |
| 320 × 240 | 4 | 20.0 Hz | 139 of 139 | 825 kB/s |
| 320 × 240 | 8 | 12.8 Hz | 19 of 124 | 1021 kB/s |

Air65 on channel R3, NTSC, color, 160 × 120, 4 bits per pixel, antenna attached, 12 seconds:

| Value | Result |
| --- | ---: |
| Complete pictures per second | 53.8 |
| Complete pictures | 645 of 649 |
| Refresh rate | 58.2 Hz |
| Refresh rate from the first row on | 59.5 Hz |
| Data | 732 kB/s |
| Damaged rows | 0 of 83,761 |
| Longest pause between rows | 7.5 ms |
| Delay from antenna to screen | Not specified |

At 240 × 180 in grayscale, on the same channel, 148 of 148 pictures were complete in 5.3 seconds with a signal.

### Build and test

| File | Content |
| --- | --- |
| `src/` | Video over USB: position in the sample ring, line tracking, rows, color, sizes, packets, port |
| `upstream-commit.txt`, `c5vrx.patch` | Commit of C5VRX and the changes to its files |
| `version.txt` | Version that the program reports and the viewer reads |
| `build.sh` | Builds into `build/`. Opens no port |
| `test.sh`, `tests/` | Tests on the computer with a simulated transmitter, receive DMA and USB port |
| `assemble.sh` | Joins C5VRX, the patch and `src/` for the build and the tests |
| `image/` | Program ready to write |

```sh
git clone https://github.com/Twotoz/C5VRX "$HOME/esp/C5VRX"
. "$HOME/esp/esp-idf/export.sh"
export C5VRX="$HOME/esp/C5VRX"
./video/firmware/build.sh          # for the XIAO ESP32-C5, into build/psram/
./video/firmware/build.sh plain    # preview: board without PSRAM
./video/firmware/test.sh           # needs a C compiler and Python 3, no ESP-IDF
```

Without `C5VRX`, both scripts use `reference/C5VRX`, which [fetch_references.sh](../../tools/fetch_references.sh) downloads.

The image was built with ESP-IDF 6.2-dev at `25fe69f9`. C5VRX specifies ESP-IDF 6.0.2. The build needs the `libphy.a` that C5VRX expects and stops with any other. With the same ESP-IDF, a new build differs from the image only in the build time and the checksums that include it.

### License

[GPL-3.0-only](LICENSE). Authors and sources: [NOTICE](NOTICE).

---

## Español

El programa demodula el video en el chip, sigue sus líneas y manda cada fila de la imagen en un paquete. Es [C5VRX](https://github.com/Twotoz/C5VRX), de Twotoz, con video por USB. El [visor](../../web/README.md#español) muestra la imagen y el [protocolo USB](../../docs/usb-video.md#español) describe los paquetes.

**Para uso en banco, con el dron sujeto y sin hélices. No vueles con este video.**

### Placa

- **Seeed Studio XIAO ESP32-C5** con 8 MB de flash y 8 MB de PSRAM. La imagen de [`image/`](image) necesita la PSRAM.
- **Antena de 5,8 GHz** para el conector U.FL de la placa. Sin soldaduras.
- **Dejá los pines sin conectar.** El programa usa varios como salida.

### Estado

| Función | Estado | Verificado con |
| --- | --- | --- |
| Video NTSC en color, 160 × 120 | Funciona | XIAO ESP32-C5 y BETAFPV Air65 |
| Video NTSC en escala de grises, 240 × 180 | Funciona | XIAO ESP32-C5 y BETAFPV Air65 |
| Video NTSC en escala de grises, 320 × 240 | Experimental | XIAO ESP32-C5 y su imagen de prueba |
| Tamaño automático | Experimental | XIAO ESP32-C5 y su imagen de prueba |
| Búsqueda de canales | Experimental | XIAO ESP32-C5 y BETAFPV Air65 |
| Video PAL | Vista previa | Transmisor simulado |
| Placa sin PSRAM | Vista previa | Compilación |

### Grabarlo en la placa

1. **Poné la antena antes de dar corriente a la placa.**
2. Cerrá el visor y cualquier otro programa que use el puerto. Dejá conectada una sola placa.
3. Instalá esptool 5, entrá en `video/firmware/image` y comprobá los archivos.

```sh
python3 -m pip install "esptool>=5"
shasum -a 256 -c SHA256SUMS
```

4. Poné la placa en modo de carga: desconectá el USB, mantené apretado **BOOT**, conectá el USB y soltá **BOOT**. Asigná `PORT` a su puerto, por ejemplo `/dev/cu.usbmodem101` en Mac o `/dev/ttyACM0` en Linux.
5. Guardá una copia de toda la flash. Tenela en un lugar privado, porque puede contener claves.

```sh
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset read-flash 0 ALL "$HOME/c5-backup.bin"
```

6. Repetí el paso 4 y grabá el programa.

```sh
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset write-flash @flash_args
```

La placa está lista unos 5 segundos después. Abrí el [visor](../../web/README.md#español) y conectala.

**Dejá `--before` y `--after` como están.** Un reinicio por RTS deja a la ESP32-C5 en modo de carga, y el reinicio normal de esptool cuelga un receptor en marcha hasta que la placa pierde la corriente. Por la misma razón, no uses `idf.py flash` ni `idf.py monitor`.

### Teclas

Son letras sueltas por el puerto serie, sin Enter. Las mayúsculas y las minúsculas son distintas. El visor manda las que necesita.

| Tecla | Función |
| --- | --- |
| `V` | Prende o apaga el video por USB |
| `P` | Tamaño siguiente: automático, rápido, normal, nítido |
| `p` | Tamaño automático |
| `B` | 4 u 8 bits por píxel |
| `t` | Imagen de prueba hecha por la placa, sin transmisor |
| `@R3` | Canal por su nombre: banda R, A, B, E, F o L y número del 1 al 8 |
| `b`, `c` | Banda siguiente, canal siguiente |
| `s` | Búsqueda en los 48 canales, unos 10 segundos |
| `T`, `h` | Estado, ayuda |
| `K` | Optimización completa de la radio (`B` en C5VRX). El video se detiene mientras tanto |
| `` ` `` | Reinicio en modo de carga, como el paso 4 |

`h` muestra las otras teclas, que son las de C5VRX.

Mientras hay imagen, el registro de vuelo de C5VRX espera en la memoria. Esa parte del registro se pierde si la placa se queda sin corriente.

### Tamaños

| Tamaño | NTSC | PAL (vista previa) |
| --- | --- | --- |
| Rápido | 160 × 120 | 160 × 144 |
| Normal | 240 × 180 | 240 × 216 |
| Nítido | 320 × 240 | 320 × 288 |

El programa arranca con el tamaño automático y 4 bits por píxel. **El tamaño automático pasa a 240 × 180, que es en escala de grises. El tamaño rápido da color.** El color necesita NTSC y 4 bits por píxel, y llega con una de cada cuatro filas.

Una imagen del tamaño normal toma sus filas de dos campos de video, y una del tamaño nítido, de tres. En los movimientos rápidos, las filas vecinas pueden verse como un peine.

### Valores medidos

Frecuencia de refresco = filas recibidas por segundo ÷ filas de la imagen. Una fila que llega dos veces cuenta dos veces. Una imagen está completa cuando llegaron todas sus filas. La primera y la última de una grabación están cortadas y no cuentan.

Imagen de prueba de la placa, NTSC, en escala de grises, en una XIAO ESP32-C5 conectada a una Mac, 7 segundos por tamaño:

| Imagen | Bits por píxel | Refresco | Imágenes completas | Datos |
| --- | ---: | ---: | ---: | ---: |
| 160 × 120 | 4 | 59,9 Hz | 416 de 416 | 662 kB/s |
| 240 × 180 | 4 | 30,0 Hz | 207 de 207 | 712 kB/s |
| 320 × 240 | 4 | 20,0 Hz | 139 de 139 | 825 kB/s |
| 320 × 240 | 8 | 12,8 Hz | 19 de 124 | 1021 kB/s |

Air65 en el canal R3, NTSC, color, 160 × 120, 4 bits por píxel, antena puesta, 12 segundos:

| Valor | Resultado |
| --- | ---: |
| Imágenes completas por segundo | 53,8 |
| Imágenes completas | 645 de 649 |
| Refresco | 58,2 Hz |
| Refresco desde la primera fila | 59,5 Hz |
| Datos | 732 kB/s |
| Filas dañadas | 0 de 83.761 |
| Pausa más larga entre filas | 7,5 ms |
| Retardo de la antena a la pantalla | Sin especificar |

Con 240 × 180 en escala de grises, en el mismo canal, llegaron completas 148 de 148 imágenes en 5,3 segundos con señal.

### Compilar y probar

| Archivo | Contenido |
| --- | --- |
| `src/` | Video por USB: posición en el anillo de muestras, seguimiento de líneas, filas, color, tamaños, paquetes, puerto |
| `upstream-commit.txt`, `c5vrx.patch` | Commit de C5VRX y los cambios en sus archivos |
| `version.txt` | Versión que informa el programa y lee el visor |
| `build.sh` | Compila en `build/`. No abre ningún puerto |
| `test.sh`, `tests/` | Pruebas en la computadora con transmisor, DMA de recepción y puerto USB simulados |
| `assemble.sh` | Une C5VRX, el parche y `src/` para la compilación y las pruebas |
| `image/` | Programa listo para grabar |

```sh
git clone https://github.com/Twotoz/C5VRX "$HOME/esp/C5VRX"
. "$HOME/esp/esp-idf/export.sh"
export C5VRX="$HOME/esp/C5VRX"
./video/firmware/build.sh          # para la XIAO ESP32-C5, en build/psram/
./video/firmware/build.sh plain    # vista previa: placa sin PSRAM
./video/firmware/test.sh           # necesita un compilador de C y Python 3, sin ESP-IDF
```

Sin `C5VRX`, los dos scripts usan `reference/C5VRX`, que descarga [fetch_references.sh](../../tools/fetch_references.sh).

La imagen se compiló con ESP-IDF 6.2-dev en `25fe69f9`. C5VRX indica ESP-IDF 6.0.2. La compilación necesita la `libphy.a` que espera C5VRX y se detiene con cualquier otra. Con la misma ESP-IDF, una compilación nueva difiere de la imagen solo en la hora de compilación y en las sumas que la incluyen.

### Licencia

[GPL-3.0-only](LICENSE). Autores y fuentes: [NOTICE](NOTICE).

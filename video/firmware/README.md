# Programa de la ESP32-C5 · ESP32-C5 program

**En desarrollo, no sirve para volar · Work in progress, not for flying**

[Español](#español) · [English](#english) · [Visor / Viewer](../../web/README.md) · [Formato de los paquetes / Packet format](../../docs/usb-video.md#packet-format)

## Español

La ESP32-C5 recibe el video analógico de 5,8 GHz con su propia radio, sigue las líneas de la imagen y manda cada fila por USB. Solo recibe. Es [C5VRX](https://github.com/Twotoz/C5VRX), el receptor de Twotoz, con cambios para mandar el video por USB. La versión es `usbvideo14`.

> **No lo uses para volar.** A la imagen le faltan filas y su retardo no está medido. Probalo en el banco, con el dron sujeto y sin hélices.

### Qué placa

Una **Seeed Studio XIAO ESP32-C5**, con 8 MB de flash y 8 MB de PSRAM, y una antena de 5,8 GHz para su conector U.FL. No hace falta soldar nada. No conectes nada a los pines: el receptor usa varios como salida. La imagen de [`image/`](image) no arranca en una placa sin PSRAM.

### Grabarla

1. **Poné la antena antes de dar corriente a la placa.**
2. Cerrá el visor y cualquier otro programa que use el puerto. Dejá conectada una sola placa.
3. Instalá esptool 5 (`python3 -m pip install esptool`), entrá en `video/firmware/image` y comprobá los archivos.

```sh
shasum -a 256 -c SHA256SUMS
```

4. Poné la placa en modo de carga: desconectá el USB, mantené apretado **BOOT**, conectá el USB y soltá **BOOT**. Asigná `PORT` a su puerto, por ejemplo `/dev/cu.usbmodem101` en Mac o `/dev/ttyACM0` en Linux.
5. Guardá una copia de toda la flash. Tenela en un lugar privado, porque puede contener claves.

```sh
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset read-flash 0 ALL "$HOME/c5-backup.bin"
```

6. Repetí el paso 4 y grabá.

```sh
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset write-flash @flash_args
```

La placa está lista unos 5 segundos después. Abrí el [visor](../../web/README.md) y conectala.

**No cambies `--before` ni `--after`.** Un reinicio por RTS deja a una C5 en modo de carga. Según C5VRX, el reinicio normal de esptool con el receptor en marcha cuelga la placa hasta que le saques la corriente. Por eso tampoco uses `idf.py flash` ni `idf.py monitor`.

Para volver al programa anterior, repetí el paso 4 y usá el comando del paso 6 con `write-flash 0x0 "$HOME/c5-backup.bin"`.

### Teclas

Son letras sueltas por el puerto serie, sin Enter. Las mayúsculas importan. El visor manda las que necesita.

| Tecla | Qué hace |
| --- | --- |
| `V` | Prende o apaga el video por USB |
| `P`, `p` | Tamaño siguiente (automático, rápido, normal, nítido). Vuelve al automático |
| `B` | 4 u 8 bits por píxel |
| `t` | Imagen de prueba hecha por la placa, sin transmisor |
| `@R3` | Canal por su nombre: banda R, A, B, E, F o L y número del 1 al 8 |
| `b`, `c` | Banda siguiente, canal siguiente |
| `s` | Busca en los 48 canales, unos 10 segundos |
| `T`, `h` | Estado, ayuda |
| `` ` `` | Reinicia en modo de carga, como el paso 4 |

`K` inicia la optimización completa de la radio, que en C5VRX está en `B`. Las otras teclas son las de C5VRX.

### Tamaños y mediciones

Las imágenes por segundo son **filas recibidas por segundo divididas por el alto de la imagen**. No son imágenes completas.

Con la imagen de prueba, una placa y una Mac. Mide el procesador y el puerto, no la recepción.

| Tamaño | NTSC | PAL | Bits | Imágenes/s | kB/s |
| --- | --- | --- | --- | ---: | ---: |
| Rápido | 160 × 120 | 160 × 144 | 4 | 46,6 | 515 |
| Normal | 240 × 180 | 240 × 216 | 4 | 28,3 | 673 |
| Nítido | 320 × 240 | 320 × 288 | 4 | 17,1 | 706 |
| Nítido | 320 × 240 | 320 × 288 | 8 | 8,9 | 706 |

Con un dron real: NTSC en R3, antena puesta, tamaño rápido, 8 segundos.

| Medición | Valor |
| --- | --- |
| Imágenes por segundo | 29 en los 8 segundos, 34 desde la primera fila |
| Imágenes completas | **3 de 268** |
| Imagen mediana | **94 de 120 filas**. Las demás muestran lo anterior |
| Filas dañadas | Ninguna |
| Pausa más larga entre filas | 32 ms |

El color llega solo en el tamaño rápido, con NTSC y 4 bits, en una de cada cuatro filas.

### Qué falta

- **Completar las imágenes.** El control de frecuencia ocupa el procesador unos 20 ms cada 68 ms, y en ese tiempo se pierden filas. En la prueba de 8 segundos el receptor perdió las líneas 7 veces y las volvió a encontrar.
- Medir el retardo de la antena a la pantalla.
- Probar PAL con un transmisor real. Hoy llega solo en gris.
- Comparar los colores con una carta conocida.
- Probar más de una placa y la variante sin PSRAM, que compila pero nunca se grabó.
- Revisar la salida analógica de C5VRX con el video por USB encendido. Mientras `V` está activo, la ganancia se ajusta con menos frecuencia. Si el programa de la computadora se cierra de golpe, sigue así hasta otro `V` o un reinicio.
- El contador `color=` de `T` puede salir mal si el video se apaga en ese mismo instante.
- Al arrancar, la calibración de fábrica de la radio puede usar por un momento el transmisor del chip. Esa emisión no se midió.

### Compilar y probar

Los archivos y los comandos están en [Build and test](#build-and-test).

## English

The ESP32-C5 receives analog 5.8 GHz video with its own radio, follows the lines of the picture and sends each row over USB. It only receives. It is [C5VRX](https://github.com/Twotoz/C5VRX), the receiver by Twotoz, with changes that send the video over USB. The version is `usbvideo14`.

> **Not for flying.** Rows of the picture are missing and its delay has not been measured. Try it on the bench, with the drone secured and without propellers.

### Which board

A **Seeed Studio XIAO ESP32-C5** with 8 MB of flash and 8 MB of PSRAM, and a 5.8 GHz antenna for its U.FL connector. Nothing has to be soldered. Connect nothing to the pins: the receiver drives several of them. The image in [`image/`](image) does not start on a board without PSRAM.

### Write it

1. **Attach the antenna before the board gets power.**
2. Close the viewer and every other program that uses the port. Leave a single board connected.
3. Install esptool 5 (`python3 -m pip install esptool`), go to `video/firmware/image` and check the files.

```sh
shasum -a 256 -c SHA256SUMS
```

4. Put the board into its loader: unplug USB, hold **BOOT**, plug USB in and let go of **BOOT**. Set `PORT` to its port, for example `/dev/cu.usbmodem101` on a Mac or `/dev/ttyACM0` on Linux.
5. Back up the whole flash. Keep the copy private, it may hold passwords.

```sh
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset read-flash 0 ALL "$HOME/c5-backup.bin"
```

6. Repeat step 4 and write.

```sh
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset write-flash @flash_args
```

The board is ready about 5 seconds later. Open the [viewer](../../web/README.md) and connect it.

**Keep `--before` and `--after` as they are.** A reset by RTS leaves a C5 in the loader. According to C5VRX, esptool's normal reset on a running receiver hangs the board until it loses power. For the same reason use neither `idf.py flash` nor `idf.py monitor`.

To go back to the earlier program, repeat step 4 and use the command of step 6 with `write-flash 0x0 "$HOME/c5-backup.bin"`.

### Keys

Single characters over the serial port, without Enter. Capitals matter. The viewer sends the ones it needs.

| Key | What it does |
| --- | --- |
| `V` | Switches the USB video on or off |
| `P`, `p` | Next size (automatic, fast, normal, sharp). Back to automatic |
| `B` | 4 or 8 bits per pixel |
| `t` | Test picture made by the board, without a transmitter |
| `@R3` | Channel by name: band R, A, B, E, F or L and a number from 1 to 8 |
| `b`, `c` | Next band, next channel |
| `s` | Scans the 48 channels, about 10 seconds |
| `T`, `h` | Status, help |
| `` ` `` | Restarts into the loader, like step 4 |

`K` starts the full optimization of the radio, which is `B` in C5VRX. The other keys are those of C5VRX.

### Sizes and measurements

Pictures a second are **rows received in a second divided by the height of the picture**. They are not complete pictures.

With the test picture, one board and one Mac. This measures the processor and the port, not the reception.

| Size | NTSC | PAL | Bits | Pictures/s | kB/s |
| --- | --- | --- | --- | ---: | ---: |
| Fast | 160 × 120 | 160 × 144 | 4 | 46.6 | 515 |
| Normal | 240 × 180 | 240 × 216 | 4 | 28.3 | 673 |
| Sharp | 320 × 240 | 320 × 288 | 4 | 17.1 | 706 |
| Sharp | 320 × 240 | 320 × 288 | 8 | 8.9 | 706 |

With a real drone: NTSC on R3, antenna attached, fast size, 8 seconds.

| Measurement | Value |
| --- | --- |
| Pictures a second | 29 over the 8 seconds, 34 from the first row on |
| Complete pictures | **3 of 268** |
| Median picture | **94 of 120 rows**. The others show what was there before |
| Damaged rows | None |
| Longest pause between rows | 32 ms |

Color arrives only in the fast size, with NTSC and 4 bits, on every fourth row.

### What is open

- **Complete pictures.** The frequency control holds the processor for about 20 ms every 68 ms, and rows are lost meanwhile. In the test of 8 seconds the receiver lost the lines 7 times and found them again.
- The delay from antenna to screen has not been measured.
- PAL has not been tried with a real transmitter. It arrives in grey only.
- The colors have not been compared with a known chart.
- One board has been tried. The variant without PSRAM builds, but was never written to a board.
- The analog output of C5VRX has not been checked with the USB video on. While `V` is active the gain is adjusted less often. If the program on the computer ends abruptly, this lasts until another `V` or a restart.
- The counter `color=` of `T` can be wrong when the video is switched off at that very moment.
- At the start the vendor's calibration of the radio may use the transmitter of the chip for a moment. That emission has not been measured.

### Build and test

| File | Content |
| --- | --- |
| `upstream-commit.txt`, `c5vrx.patch` | The commit of C5VRX and the changes to its own files |
| `src/` | The files that this project adds |
| `version.txt` | The version that the program reports and the viewer reads |
| `build.sh` | Builds in `build/`. It never opens a port |
| `test.sh`, `tests/` | Tests on a computer with a made-up transmitter |
| `image/` | The program ready to write, variant `psram` |

ESP-IDF 6.0.2 is the version that C5VRX names. Another one works only if it brings the same `libphy.a` for the C5. The build checks this and stops otherwise. The image was built with ESP-IDF 6.2-dev at `25fe69f9`.

```sh
git clone https://github.com/Twotoz/C5VRX "$HOME/esp/C5VRX"
. "$HOME/esp/esp-idf/export.sh"
export C5VRX="$HOME/esp/C5VRX"
./video/firmware/build.sh          # psram, for the XIAO ESP32-C5
./video/firmware/build.sh plain    # also starts without PSRAM
./video/firmware/test.sh           # needs a C compiler and Python 3
```

Without `C5VRX` the script takes the copy in `reference/`, which [fetch_references.sh](../../tools/fetch_references.sh) downloads. The image in `image/` is the measured one. A new build of this folder differs from it only in the build time, the SHA-256 of the ELF file and the checksums over both, so the sums of the files differ too.

[GPL-3.0-only](LICENSE). Sources and authors: [NOTICE](NOTICE).

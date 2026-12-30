# ESP-FPV · Waveshare ESP32-C5-LCD-1.47

[English](#english) · [Español](#español) · [Build / Compilación](#build--compilación)

## English

![Startup, channel scan, no signal and manual tuning on the board's screen](../../../docs/media/lcd147-screens-en.png)

The 4 MB Waveshare receives analog 5.8 GHz video on its own LCD. Power it through USB-C. It starts and tunes without a computer, Wi-Fi or a browser session. Use a supply that stays on under the board's load. The 2.4 GHz legend on the splash refers to the project's separate control radio. This receiver handles video only. Use it on the bench with the aircraft disarmed and the propellers removed.

### Write the ready program

[`image/`](image) holds the program ready to write, version `5.0.0-lcd1`. Its screens are in Spanish. The source in this folder is `5.0.0-lcd2`, with screens in English and Spanish. To use it, [build it](#build--compilación). Both are only for the Waveshare ESP32-C5-LCD-1.47 with 4 MB. The commands are for macOS and Linux and need Python 3.10 or newer.

1. Close the viewer. Unplug the board, hold **BOOT**, plug USB in and release **BOOT**. Set `PORT` to its port, for example `export PORT=/dev/cu.usbmodem101` on a Mac or `export PORT=/dev/ttyACM0` on Linux.
2. From the repository root, install esptool 5 and check the files.

```sh
cd video/firmware/lcd/image
python3 -m venv "$HOME/esptool-env"
. "$HOME/esptool-env/bin/activate"
python3 -m pip install "esptool>=5"
shasum -a 256 -c SHA256SUMS
```

3. Back up the whole flash. Keep the copy private, it can contain passwords.

```sh
umask 077
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset read-flash 0 ALL "$HOME/esp-fpv-backup-lcd-$(date +%Y%m%d-%H%M%S).bin"
```

4. Repeat step 1 and write the program. The bootloader and the partition table of the manufacturer stay in place.

```sh
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset write-flash 0x10000 c5vrx5.bin
```

This is the command verified on the board. On a board with another partition table, put `write-flash @flash_args` in place of `write-flash 0x10000 c5vrx5.bin`. That also replaces the bootloader and the table, and the data of the earlier program can become inaccessible.

To go back, repeat step 1 and write your copy with the same options: `write-flash 0 BACKUP.bin`.

### Tune with BOOT

Keep the USB connector on the left. Release BOOT during power-up. A hold lasts about 0.7 s. Two dots on screen mean two quick taps within 0.35 s. The yellow line means hold.

| Screen | Tap | Double tap | Hold |
| --- | --- | --- | --- |
| No signal | Search | Menu | Enter manual tuning |
| Searching | Stop at the channel on screen | Menu | Manual tuning |
| Manual | Next channel | Next band, same number | Hold channel and return |
| Live video | Start recording | Menu | Toggle 4:3 / wide |
| Recording | Stop and close file | Ignored | Ignored |
| Menu | Next option | Back | Select |

With video, double tap to open the menu, then hold on **Channel**. In manual mode, a tap takes B1 to B2. Wait for the change. A double tap takes B2 to E2. Manual mode stays active when video appears. Hold BOOT to leave it before recording.

The 48 cells appear only during a search. Bands run R, A, B, E, F, L with eight channels per row. The white outline follows the tuner. Dark green shows checked channels, bright green marks candidates. Lock requires stable video synchronization. The vertical meter uses relative video strength after lock. In 4:3 the left margin shows the channel, MHz and, when identified, PAL or NTSC. **Signal bar** toggles the side indicators.

Stopping or manually tuning pauses automatic searches. The channel stays fixed for this session. Choose **Save** to save channel, view, color, automatic search, meter and language on the card. With automatic search on, the receiver tries the selected channel before the first sweep and retries after about 25 s without video.

### Language of the screen

Version `5.0.0-lcd2` starts in English. For Spanish, double tap, tap until **Language** is the yellow row and hold. The change is immediate. **Save** keeps it on the card. Without a card the board starts in English again. A card with settings from version `5.0.0-lcd1` starts in Spanish.

### Connect to ESP-FPV

Open [C5 display](http://127.0.0.1:8785/?display=c5&lang=en) in the [local viewer](../../../web/README.md#english). Use a USB data cable, click **Connect USB** and select the display board. Change channels with the arrows or list. During a scan, click any cell or **Hold**. Choose **Save for next startup** to persist the settings. Use desktop Chrome with Web Serial. Wait for the channel to appear while the board starts.

| Mode | What to expect |
| --- | --- |
| **Control** | Change the channel, picture, automatic scan and meter. Video plays locally. Settings persist only after you save them. |
| **Video** | Watch on the LCD and in the browser at the same time. The board temporarily switches to 4:3 and sends 224 × 168 JPEG frames without receiver overlays. With no signal, choose **Test picture · 12 s**. This shows a moving test pattern without recording. |
| **Files** | Pause video and list up to eight completed C5 clips per page. Use **Download** to copy a verified AVI. A tap on BOOT or a switch to Control exits Files. |

Stop recording and wait for **Guardado** before changing modes. Leave the C5 powered if it is saving to the card. Disconnecting the panel returns the board to Control. If the host disappears while power remains on, the board times out after about seven seconds. Older LCD firmware offers Control only.

The [native USB Serial/JTAG controller](https://docs.espressif.com/projects/esp-idf/en/stable/esp32c5/api-guides/usb-serial-jtag-console.html) has a fixed function. Files transfers recordings over serial. To mount the card as a disk, turn the board off and use a card reader. See the [USB protocol and test notes](USB.md).

[All 10 screens and settings](../../../docs/c5-lcd.md#english) · [Ten LCD menu options](../../../docs/c5-lcd.md#lcd-menu) · [Test pattern from a physical C5](../../../docs/media/lcd147-modes.png)

[![Example of the viewer with a simulated port and picture diagnostics open](../../../docs/media/lcd147-diagnostics-en.png)](../../../docs/c5-lcd.md#diagnostics)

### microSD

Insert the card with power off. A mounted card is needed to save settings or record. With live video, tap BOOT once and wait for **REC**. Tap again and wait for **Guardado** and the filename before removing power. Clips use MJPEG video in AVI, 224 × 168, without audio or the receiver's overlays. Recording temporarily uses 4:3. Each new clip uses an unused name such as `FPV00001.AVI`. At 2,688 frames the next segment starts in another file. Losing sync closes the current file. A power cut during a write can damage the file or the volume.

**Formatting erases the entire card.** There is no automatic format on startup or mount failure. Back up any files first. The formatter accepts supported 1–32 GiB cards with 512-byte sectors. Stop scanning, recording and the video source first. On the LCD select **Preparar SD**, release BOOT, then hold it again for 3 s to confirm. A tap cancels. In the browser review the card and type the displayed confirmation word. Keep power connected until completion.

## Español

![Arranque, barrido, sin señal y sintonía manual en la pantalla de la placa](../../../docs/media/lcd147-screens-es.png)

La Waveshare de 4 MB recibe video analógico de 5,8 GHz en su propia pantalla. Se alimenta por USB-C. Funciona sin computadora, Wi-Fi ni navegador. Si usás una batería externa, comprobá que mantenga la alimentación. El rótulo de 2,4 GHz del arranque identifica la radio de control independiente del proyecto. Esta placa recibe video. Usala en banco con el dron desarmado y sin hélices.

### Grabar el programa listo

En [`image/`](image) está el programa listo para grabar, versión `5.0.0-lcd1`. Sus pantallas están en español. El código de esta carpeta es `5.0.0-lcd2`, con pantallas en español e inglés. Para usarlo, [compilalo](#build--compilación). Los dos son solo para la Waveshare ESP32-C5-LCD-1.47 de 4 MB. Los comandos son para macOS y Linux y necesitan Python 3.10 o posterior.

1. Cerrá el visor. Desconectá la placa, mantené **BOOT**, conectá el USB y soltá **BOOT**. Poné su puerto en `PORT`, por ejemplo `export PORT=/dev/cu.usbmodem101` en Mac o `export PORT=/dev/ttyACM0` en Linux.
2. Desde la raíz del repositorio, instalá esptool 5 y comprobá los archivos.

```sh
cd video/firmware/lcd/image
python3 -m venv "$HOME/esptool-env"
. "$HOME/esptool-env/bin/activate"
python3 -m pip install "esptool>=5"
shasum -a 256 -c SHA256SUMS
```

3. Guardá una copia de toda la flash. Tenela en un lugar privado, porque puede contener claves.

```sh
umask 077
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset read-flash 0 ALL "$HOME/esp-fpv-backup-lcd-$(date +%Y%m%d-%H%M%S).bin"
```

4. Repetí el paso 1 y grabá el programa. El cargador y la tabla de particiones del fabricante quedan como están.

```sh
python3 -m esptool --chip esp32c5 --port "${PORT:?}" --before no-reset --after watchdog-reset write-flash 0x10000 c5vrx5.bin
```

Este es el comando verificado en la placa. En una placa con otra tabla de particiones, poné `write-flash @flash_args` en lugar de `write-flash 0x10000 c5vrx5.bin`. Así también se reemplazan el cargador y la tabla, y los datos del programa anterior pueden quedar inaccesibles.

Para volver atrás, repetí el paso 1 y grabá tu copia con las mismas opciones: `write-flash 0 COPIA.bin`.

### Sintonizar con BOOT

Colocá el USB a la izquierda. Al encender, dejá libre BOOT. La raya amarilla indica que mantengas el botón unos 0,7 s. Dos puntos indican dos toques rápidos en menos de 0,35 s.

| Pantalla | Un toque | Dos toques | Mantener |
| --- | --- | --- | --- |
| Sin señal | Buscar | Menú | Entrar en Manual |
| Buscando | Frenar en el canal que ves | Menú | Entrar en Manual |
| Manual | Siguiente canal | Siguiente banda con el mismo número | Fijar y volver |
| Con video | Empezar a grabar | Menú | Alternar 4:3 y Ancho |
| Grabando | Cerrar el archivo | Sin acción | Sin acción |
| Menú | Siguiente opción | Volver | Elegir |

Si ya tenés imagen, tocá dos veces y mantené en **Canal**. En Manual, un toque pasa de B1 a B2. Esperá a que cambie. Dos toques pasan de B2 a E2. Si aparece imagen, seguís en Manual. Mantené BOOT para fijar el canal y salir antes de grabar.

La grilla aparece solo mientras busca. Tiene seis filas R, A, B, E, F y L, con ocho canales por fila. El marco blanco sigue al sintonizador. El verde oscuro marca los canales revisados y el verde brillante señala posibles fuentes de video. La placa confirma la imagen cuando sincroniza. La barra vertical muestra la intensidad relativa del video sincronizado. En 4:3, el margen izquierdo muestra canal, MHz y PAL o NTSC cuando se reconoce. **Barra de señal** permite ocultar los indicadores laterales.

Al frenar o elegir un canal se pausa la búsqueda automática durante la sesión. Para conservarlo al apagar, elegí **Guardar**. La tarjeta guarda canal, vista, color, búsqueda automática, barra e idioma. Con búsqueda automática, primero se prueba el canal elegido. Si sigue sin imagen, el barrido se repite después de unos 25 s.

### Idioma de la pantalla

La versión `5.0.0-lcd2` arranca en inglés. Para pasarla a español, tocá dos veces, avanzá con toques hasta que **Language** quede en amarillo y mantené. Cambia en el momento. **Guardar** lo conserva en la tarjeta. Sin tarjeta, vuelve a arrancar en inglés. Una tarjeta con ajustes de la versión `5.0.0-lcd1` arranca en español.

### Configurar desde ESP-FPV

Abrí [Pantalla C5](http://127.0.0.1:8785/?display=c5&lang=es) en el [visor local](../../../web/README.md#español). Conectá un cable USB de datos, pulsá **Conectar por USB** y elegí la placa con pantalla. Usá las flechas o la lista. Durante el barrido, tocá cualquier casilla o **Frenar**. Con **Guardar para el arranque** conservás la configuración. Usá Chrome de escritorio con Web Serial. Esperá a que aparezca el canal mientras arranca la placa.

| Modo | Qué podés hacer |
| --- | --- |
| **Control** | Ajustar el canal, la imagen, la búsqueda automática y la barra de señal. La placa muestra el video en su pantalla. Para conservar los ajustes tenés que guardarlos. |
| **Video** | Ver la imagen en la C5 y en el navegador a la vez. La placa pasa temporalmente a 4:3 y envía cuadros JPEG de 224 × 168 sin los indicadores del receptor. Sin señal, elegí **Probar imagen · 12 s** para ver una carta en movimiento sin grabar. |
| **Archivos** | Pausar el video y ver hasta ocho grabaciones terminadas por página. **Descargar** copia el AVI después de verificarlo. Para salir volvé a Control o tocá BOOT una vez. |

Para cambiar de modo mientras grabás, primero detené la grabación y esperá **Guardado**. Dejá la placa encendida mientras guarda. Al desconectar el panel, la C5 vuelve a Control. Si el navegador deja de responder y la placa sigue alimentada, vuelve sola al cabo de unos siete segundos. El firmware anterior de la pantalla solo admite Control.

El [USB Serial/JTAG nativo](https://docs.espressif.com/projects/esp-idf/en/stable/esp32c5/api-guides/usb-serial-jtag-console.html) tiene funciones fijas. Archivos copia las grabaciones por serie. Si necesitás ver la tarjeta como disco, apagá la placa y usá un lector de microSD. Consultá el [protocolo USB y las pruebas](USB.md#español).

[Las 10 capturas y sus opciones](../../../docs/c5-lcd.md#español) · [Las diez opciones del menú](../../../docs/c5-lcd.md#menú-de-la-placa) · [Carta de prueba de una C5 física](../../../docs/media/lcd147-modes.png)

[![Ejemplo del visor con un puerto simulado y el diagnóstico de imagen abierto](../../../docs/media/lcd147-diagnostics-es.png)](../../../docs/c5-lcd.md#diagnóstico)

### microSD y grabación

Colocá la tarjeta con la placa apagada. Para guardar ajustes y grabar hace falta una tarjeta montada. Con imagen en vivo, tocá BOOT una vez y esperá a ver **REC**. Tocá de nuevo y esperá **Guardado** y el nombre del archivo antes de desconectarla. El video se guarda en AVI con MJPEG a 224 × 168, sin audio ni indicadores del receptor. Mientras graba se usa 4:3. Cada archivo recibe un nombre libre como `FPV00001.AVI`. Cada 2.688 cuadros empieza otro segmento. Si se pierde la sincronización, se cierra el archivo. Un corte de alimentación durante la escritura puede dañar el archivo o la tarjeta.

**El formateo borra toda la tarjeta.** La placa nunca formatea al arrancar o ante un error de montaje. Hacé una copia antes de continuar. Se admiten tarjetas compatibles de 1 a 32 GiB con sectores de 512 bytes. Frená la búsqueda y la grabación y apagá la fuente de video. En el menú elegí **Preparar SD**, soltá BOOT y mantenelo otra vez durante 3 s para confirmar. Un toque cancela. En la web revisá la capacidad y escribí la palabra indicada. Mantené la alimentación hasta que termine.

## Build / Compilación

Follow the [USB receiver prerequisites](../README.md#build-and-test) for the pinned C5VRX clone and ESP-IDF. Run these steps from the repository root, after activating ESP-IDF. The assembled target is disposable. Building the folder `video/firmware/lcd` directly produces a read-only card and panel diagnostic.

Prepará [C5VRX y ESP-IDF](../README.md#compilar-y-probar). Desde la raíz del repositorio, con ESP-IDF activo, ejecutá los comandos siguientes. Usá una carpeta temporal para el receptor ensamblado. Si compilás directamente `video/firmware/lcd` obtenés el diagnóstico de pantalla y lectura de tarjeta.

```sh
export C5VRX="${C5VRX:-$PWD/reference/C5VRX}"
out=$(mktemp -d)
./video/firmware/lcd/assemble.sh "$out/src"
idf.py -C "$out/src" -B "$out/build" -DIDF_TARGET=esp32c5 \
  -DSDKCONFIG="$out/build/sdkconfig" -DSDKCONFIG_DEFAULTS=sdkconfig.defaults \
  -DC5VRX5_VERSION=5.0.0-lcd2 -DC5VRX5_COMMIT="$(git rev-parse --short HEAD)" build
grep -q C5VRX_PHY_PINNED=1 "$out/build/compile_commands.json"
./video/firmware/test.sh
node --test web/tests/display-link.test.mjs web/tests/display-media.test.mjs web/tests/discovery.test.mjs
# With Playwright available / Con Playwright disponible
node web/tests/display.cjs
WEBKIT=1 node web/tests/display.cjs
node web/tests/display-modes.cjs
WEBKIT=1 node web/tests/display-modes.cjs
```

- **EN** · The tested board has 4 MB flash, DIO, no PSRAM, the original bootloader and a factory app at `0x10000` of size `0x177000`. Back up the board and check the chip, pin map, bootloader and actual partition table before writing any app. Keep the verified bootloader, table and NVS. The XIAO image uses other pins and a different layout.
- **ES** · La placa probada tiene 4 MB de flash, DIO, sin PSRAM, el cargador original y una aplicación en `0x10000` de tamaño `0x177000`. Antes de escribir, respaldá la memoria y verificá chip, pines, cargador y tabla de particiones reales. Conservá el cargador, la tabla y la NVS verificados. La imagen para XIAO usa otros pines y otra distribución.

### Earlier bench measurements / Mediciones de banco anteriores

[USB modes and revised picture tests / Pruebas de modos USB y de imagen actualizada](USB.md)

Waveshare C5 LCD 1.47, ESP-IDF `25fe69f9`, 2026-12-29. Timings are from one board. The test picture enters after demodulation. USB response time measures command acknowledgment, separate from video lock.

Mediciones de una placa. La carta se inyecta después de demodular. El tiempo USB llega hasta la confirmación del comando. La sincronización de video se mide aparte.

| Test / Prueba | Result / Resultado |
| --- | --- |
| Manual selection, channel and MHz / Selección manual, canal y MHz | 48/48 · median / mediana 68 ms · max 130 ms |
| Boot with automatic search / Arranque con búsqueda automática | 48/48 · B1 → R1…L8 → B1 |
| Synthetic 4:3 / Carta 4:3 | 29.97 fps · 10.8 s |
| Synthetic wide / Carta en Ancho | 20.41 → 29.24 fps · 10.8 s |
| Automatic close on end of pattern / Cierre al terminar la carta | 193 frames / cuadros · 10.578 s · 18.25 fps |
| Earlier NTSC reception, B1 / Recepción NTSC anterior, B1 | 888 frames / cuadros · 31.3 s · 28.3 fps |

The last row predates the revised field handling. In a later visual check on B1, the observer reported an improved picture with no visible streaks. See the [separate row-loss tests](USB.md#row-loss--pérdida-de-filas). The final card trial used synthetic video. PAL passed simulated line tests. The 60 MHz display clock is a configuration target, with 40 MHz fallback if the source cannot be enabled. Card transactions keep their own clock. Recheck the driver callbacks when changing ESP-IDF. The preview above comes from `tests/display.c`. Run `node tools/lcd-art.mjs` with librsvg and ImageMagick to regenerate the labels and logo only when editing them.

La última fila corresponde al firmware anterior a la corrección de campos. En una prueba visual posterior en B1 se observó una mejora y no se vieron rayitas. Consultá las [pruebas de pérdida de filas](USB.md#row-loss--pérdida-de-filas) que se hicieron por separado. La última grabación usó video sintético. PAL pasó las pruebas de líneas simuladas. La pantalla apunta a 60 MHz y usa 40 MHz si falla la activación de esa fuente. La tarjeta mantiene su reloj propio. Si cambiás de ESP-IDF, revisá las funciones del controlador SPI. La vista previa se genera con `tests/display.c`. Para modificar rótulos o logo regenerá los recursos con `node tools/lcd-art.mjs`, librsvg e ImageMagick.

[Board / Placa](https://docs.waveshare.com/ESP32-C5-LCD-1.47/Resources-And-Documents) · [SD example / Ejemplo SD](https://github.com/waveshareteam/esp32-c5-lcd-1.47/tree/main/examples/esp-idf/05_sdcard_rw) · [ST7789V3 timing / Temporización](https://files.waveshare.com/wiki/common/ST7789V3_V0.1.pdf#page=38)

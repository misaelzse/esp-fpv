# Radio over USB

ExpressLRS 3.x at 2.4 GHz with the built-in radio of an ESP32-C6, ESP32-C3 or ESP8266.

**Experimental** · [English](#english) · [Español](#español)

> [!WARNING]
> **USE AT YOUR OWN RISK.** For bench use, without warranty of any kind. **Do not fly with it.** Remove the propellers, secure the drone and use one transmitter at a time. You are responsible for your equipment, for the safety of people around you and for the radio rules of your country.
>
> **USALO BAJO TU PROPIO RIESGO.** Para uso en banco, sin garantía de ningún tipo. **No vueles con esto.** Sacá las hélices, sujetá el dron y usá un solo transmisor a la vez. Sos responsable de tu equipo, de la seguridad de las personas a tu alrededor y de cumplir las normas de radio de tu país.

## English

### Boards

| Board | Function | Arming |
| --- | --- | --- |
| [ESP32-C6](../radio/c6/README.md), native USB, 4 MiB | Monitor. Shows the sticks and switches of a remote control and the telemetry of the drone. Receives only | Never |
| ESP32-C3, native USB, 2 MiB layout | Bench control in place of the remote control | In the browser, an [arm switch](control.md#the-arm-switch-of-drive65) without a time limit, with throttle up to 20 %. On Android, [2 seconds per press](control.md) |
| [ESP8266EX](../radio/esp8266/README.md), 160 MHz, 4 MiB, CH340 | Second bench control | Blocked in the firmware |

```text
Radio ───────── sticks ─────►  Air75
          ◄──── telemetry ───
                   │
                 C6 ── USB ──► esp-fpv

esp-fpv ── USB ──► C3 or ESP8266 ───── sticks ─────►  Air75
        ◄─────────               ◄──── telemetry ───
```

Each function has its own board. Video comes from an ESP32-C5. Several boards can share a powered USB hub. The boards reach the drone by radio only.

### Status

| Function | State | Verified with |
| --- | --- | --- |
| ESP32-C6: channels of a remote control | Experimental | ESP32-C6FH4 and radio, sticks at rest |
| ESP32-C6: telemetry of the drone | Preview | Simulated radio signals |
| ESP32-C3: flight mode, telemetry and arming for 2 seconds | Experimental | ESP32-C3 and BETAFPV Air75, with an earlier build |
| ESP32-C3: `BENCH65` control session of the present build | Preview | Simulated board and drone |
| ESP32-C3: `DRIVE65` control session, with an arm switch and free sticks while armed | Experimental | ESP32-C3 and BETAFPV Air75 on a bench: arming, throttle and disarming |
| ESP8266: control session and telemetry | Preview | Simulated board and drone |
| Range and transmit power | Not specified | |

**Experimental** runs on real hardware, for limited use. **Preview** is built and tested with simulated boards only.

### Firmware

1. [Install esptool 5](../video/firmware/README.md#write-it-to-the-board) and stay in that terminal. Connect one board with a USB data cable and close every program that uses its port.
2. [Build](#build-and-test) the image. The repository holds no ready image for these three boards. The `esp-fpv-radio.zip` package made by `tools/package.py` holds the same files under `firmware/`. Check them with `shasum -a 256 -c SHA256SUMS`.
3. Set `PORT` to the port of the board. Check the chip and the flash size, then back up the whole flash. Keep the copy private: it contains the link profile.

```sh
python3 -m esptool --port "${PORT:?}" flash-id
umask 077
python3 -m esptool --port "${PORT:?}" read-flash 0 ALL "$HOME/esp-fpv-backup-$(date +%Y%m%d-%H%M%S).bin"
```

4. Run only the command of your board. To put a backup back, erase nothing and run `python3 -m esptool --port "${PORT:?}" write-flash 0 BACKUP.bin`.

**ESP32-C3**, in `radio/firmware/build`. In the package: `firmware/esp32c3`.

```sh
python3 -m esptool --chip esp32c3 --port "${PORT:?}" write-flash 0x0 bootloader.bin 0x8000 partition-table.bin 0x10000 esp_sdr.bin
```

**ESP32-C6**, in `radio/c6/build`. In the package, the three files are in `firmware/esp32c6` without subfolders.

```sh
python3 -m esptool --chip esp32c6 --port "${PORT:?}" write-flash 0x0 bootloader/bootloader.bin 0x8000 partition_table/partition-table.bin 0x60000 c6_monitor.bin
```

**ESP8266**, in `radio/esp8266/build`. In the package: `firmware/esp8266`.

```sh
python3 -m esptool --chip esp8266 --port "${PORT:?}" write-flash 0x0 esp-fpv-esp8266-tx.bin
```

- Writing replaces the program on the board. Do not erase the whole chip and do not join the files into one image.
- The C3 and the C6 keep the link profile between `0x9000` and `0xefff`. On the C6, `0x10000` to `0x5ffff` is reserved.
- A board with another partition table uses these addresses for other data. Check the backup before writing.
- Do not write a control image to a board that drives servos.
- The ESP32-C5 has [its own steps and reset options](../video/firmware/README.md).

### Link

Each board needs the ELRS binding phrase of your remote control and drone once.

1. In the browser open **Radio**, select the board, press **Connect** and choose its port. On Android press **Connect via USB**.
2. A board without a profile offers **Link**. Enter the same phrase, with its capitals and spaces: 1 to 96 printable ASCII characters.
3. On the ESP8266 only, hold **FLASH** on the running board while you confirm. Release it when **Profile saved** appears.

**Profile saved** confirms the storage over USB. The replies of the drone appear separately.

The apps keep an existing profile and do not store the phrase. The board stores four bytes derived from it, without encryption. Linking changes neither the remote control nor the drone. To find or set the phrase, see [ExpressLRS binding](https://www.expresslrs.org/quick-start/binding/).

### Use

- **Browser:** run `node web/server.mjs` and open the panel of the [C6](http://127.0.0.1:8785/?lang=en&radio=c6), [C3](http://127.0.0.1:8785/?mode=controls&lang=en&radio=c3) or [ESP8266](http://127.0.0.1:8785/?lang=en&radio=esp8266) in desktop Chrome or Edge. The browser arms only in **Controls**, with a C3.
- **Android:** use the [app](phone-apps.md).
- **With video:** start the live video first, then open **Radio**. The panel is off while a sample or a file plays.

**Listen with the C6.** Turn the remote control on, with the arm switch off and the throttle low. The panel shows sticks and switches, and the replies of the drone when it is powered.

**Control with the C3 or the ESP8266.**

1. Remove the propellers, secure the drone and turn its own remote control off. Set up the failsafe of the drone and follow the [Betaflight safety guide](https://betaflight.com/docs/wiki/guides/current/Safety). Keep the video antenna of the drone attached and point a fan at it. Leave its battery disconnected.
2. Select one transmitter and confirm the bench conditions.
3. Press **Start disarmed** in the browser or **Look for the drone** on Android. Nothing is transmitted before. Connect the battery of the drone when the search is running.
4. The sticks unlock when the drone replies. On release they return to the center and the throttle drops. **While the drone is armed in `DRIVE65`, the throttle stays where you leave it.** Space lowers it, and **Stop** ends the session.
5. To arm in the browser, press **ARM** or **R**. **Press it again to disarm.** The motors turn until then, also with the throttle at minimum and without a time limit.
6. Press **Stop**, wait until the motors stand still and disconnect the battery. Closing the panel, hiding the tab or opening another window also ends the session.

### Limits

| Item | Value |
| --- | --- |
| Radio link | ExpressLRS 3.x, LoRa, 250 Hz, 2.4 GHz |
| Profiles | One per board |
| Listening session | 10 minutes |
| `BENCH65` session in the browser, and every session with the ESP8266 | 10 minutes |
| `DRIVE65` session of the ESP32-C3 | No time limit in the firmware. It ends after 0.28 seconds without a command |
| Boards on Android | One of each type |
| Sticks, throttle and arming | [Bench control](control.md#safety-limits) |

### USB interface

115200 baud, 8N1, one command per line. The C3, the C5 and the C6 have the same USB numbers, so the apps identify the firmware first.

| Board | USB | Question and answer |
| --- | --- | --- |
| ESP32-C3 | `303a:1001` | `CONTROLS?` → `CONTROLS 1` |
| ESP32-C6 | `303a:1001` | `ID?` → `C6MON 1 ESP32-C6 RX-ONLY ELRS3-250` |
| ESP8266 | `1a86:7523` | `ID?` → `ESPFPV 1 ESP8266 TX-BENCH 2` |

| Command | Answer |
| --- | --- |
| `MODES?` | `MODES 3`: Angle, Horizon and Air. ESP32-C3. A program without this answer has Angle and Horizon, and arms only in Angle |
| `AUXES?` | `AUXES 6`: AUX3 to AUX8 move with [`BX`](control.md#commands). ESP32-C3. A program without this answer ends the session at a `BX` line |
| `ELRSUID?` | `ELRSUID SET` or `ELRSUID NONE`. The profile itself is never sent |
| `ELRSPHRASE <phrase>` | `OK` or `ERR`. Replaces the profile. On the ESP8266 only while **FLASH** is held |
| `ELRSUID CLEAR` | `OK` or `ERR`. Removes the profile. C3 and C6 |

The other commands are in [Bench control](control.md#commands) and [ESP32-C6 monitor](../radio/c6/README.md#usb-commands). The CH340 setup follows the [Linux ch341 driver](https://github.com/torvalds/linux/blob/master/drivers/usb/serial/ch341.c) and [usb-serial-for-android](https://github.com/mik3y/usb-serial-for-android/blob/master/usbSerialForAndroid/src/main/java/com/hoho/android/usbserial/driver/Ch34xSerialDriver.java).

### Build and test

| Board | Requires | Command from the repository root | Result |
| --- | --- | --- | --- |
| ESP32-C3 | ESP-IDF 6.2, ESP-SDR with its esp-dsp submodule | `./radio/firmware/build.sh` | `radio/firmware/build/` |
| ESP32-C6 | ESP-IDF 6.2, ESP-SDR | `./radio/c6/build.sh` | `radio/c6/build/` |
| ESP8266 | Arduino CLI, core `esp8266:esp8266@3.1.2` | `./radio/esp8266/build.sh` | `radio/esp8266/build/` |

[ESP-SDR](https://github.com/ESPARGOS/esp-sdr) is a Git checkout that contains the revision in [upstream-commit.txt](../radio/firmware/upstream-commit.txt). The scripts never open a port. The images were built with ESP-IDF at commit `25fe69f9`.

```sh
git clone --recursive https://github.com/ESPARGOS/esp-sdr "$HOME/esp/esp-sdr"
. "$HOME/esp/esp-idf/export.sh"
export ESP_SDR="$HOME/esp/esp-sdr"
./radio/firmware/build.sh
./radio/c6/build.sh
./radio/esp8266/build.sh
```

`./radio/test.sh` needs a C and C++ compiler, Node 20 and Python 3, and no board. It covers the protocol, the timing and the modulation of both control boards, whole control sessions of both with a simulated drone, 300 commands of the browser against both firmwares and thirteen simulated scenarios of the C6. `--fast` leaves out the C6 scenarios. The browser tests are in the [viewer guide](../web/README.md).

License: [GPL](../radio/LICENSE).

---

## Español

### Placas

| Placa | Función | Armado |
| --- | --- | --- |
| [ESP32-C6](../radio/c6/README.md#español), USB nativo, 4 MiB | Monitor. Muestra los sticks y las llaves de un control remoto y la telemetría del dron. Solo recibe | Nunca |
| ESP32-C3, USB nativo, mapa de 2 MiB | Mando de banco en lugar del control remoto | En el navegador, una [llave de armado](control.md#la-llave-de-armado-de-drive65) sin límite de tiempo, con gas hasta 20 %. En Android, [2 segundos por pulsación](control.md#español) |
| [ESP8266EX](../radio/esp8266/README.md#español), 160 MHz, 4 MiB, CH340 | Segundo mando de banco | Bloqueado en el firmware |

```text
Radio ───────── sticks ─────►  Air75
          ◄──── telemetría ──
                   │
                 C6 ── USB ──► esp-fpv

esp-fpv ── USB ──► C3 o ESP8266 ───── sticks ─────►  Air75
        ◄─────────              ◄──── telemetría ──
```

Cada función tiene su placa. El video llega por una ESP32-C5. Varias placas pueden compartir un hub USB alimentado. Las placas llegan al dron solo por radio.

### Estado

| Función | Estado | Verificado con |
| --- | --- | --- |
| ESP32-C6: canales de un control remoto | Experimental | ESP32-C6FH4 y radio, sticks en reposo |
| ESP32-C6: telemetría del dron | Vista previa | Señales de radio simuladas |
| ESP32-C3: modo de vuelo, telemetría y armado durante 2 segundos | Experimental | ESP32-C3 y BETAFPV Air75, con una versión anterior |
| ESP32-C3: sesión de mando `BENCH65` de la versión actual | Vista previa | Placa y dron simulados |
| ESP32-C3: sesión de mando `DRIVE65`, con llave de armado y sticks libres con el dron armado | Experimental | ESP32-C3 y BETAFPV Air75 en banco: armado, gas y desarmado |
| ESP8266: sesión de mando y telemetría | Vista previa | Placa y dron simulados |
| Alcance y potencia de transmisión | Sin especificar | |

**Experimental** funciona en hardware real, con uso limitado. **Vista previa** está compilado y probado solo con placas simuladas.

### Grabar el firmware

1. [Instalá esptool 5](../video/firmware/README.md#grabarlo-en-la-placa) y seguí en esa terminal. Conectá una sola placa con un cable USB de datos y cerrá todos los programas que usen su puerto.
2. [Compilá](#compilar-y-probar) la imagen. El repositorio no trae una imagen lista para estas tres placas. El paquete `esp-fpv-radio.zip` que arma `tools/package.py` trae los mismos archivos en `firmware/`. Comprobalos con `shasum -a 256 -c SHA256SUMS`.
3. Asigná `PORT` al puerto de la placa. Comprobá el chip y el tamaño de la flash, y después guardá una copia de toda la flash. Tenela en un lugar privado: contiene el perfil de enlace.

```sh
python3 -m esptool --port "${PORT:?}" flash-id
umask 077
python3 -m esptool --port "${PORT:?}" read-flash 0 ALL "$HOME/esp-fpv-backup-$(date +%Y%m%d-%H%M%S).bin"
```

4. Ejecutá solo el comando de tu placa. Para volver a la copia guardada, no borres nada y ejecutá `python3 -m esptool --port "${PORT:?}" write-flash 0 COPIA.bin`.

**ESP32-C3**, en `radio/firmware/build`. En el paquete: `firmware/esp32c3`.

```sh
python3 -m esptool --chip esp32c3 --port "${PORT:?}" write-flash 0x0 bootloader.bin 0x8000 partition-table.bin 0x10000 esp_sdr.bin
```

**ESP32-C6**, en `radio/c6/build`. En el paquete, los tres archivos están en `firmware/esp32c6` sin subcarpetas.

```sh
python3 -m esptool --chip esp32c6 --port "${PORT:?}" write-flash 0x0 bootloader/bootloader.bin 0x8000 partition_table/partition-table.bin 0x60000 c6_monitor.bin
```

**ESP8266**, en `radio/esp8266/build`. En el paquete: `firmware/esp8266`.

```sh
python3 -m esptool --chip esp8266 --port "${PORT:?}" write-flash 0x0 esp-fpv-esp8266-tx.bin
```

- Grabar reemplaza el programa de la placa. No borres el chip completo ni unas los archivos en una sola imagen.
- La C3 y la C6 guardan el perfil de enlace entre `0x9000` y `0xefff`. En la C6, de `0x10000` a `0x5ffff` es espacio reservado.
- Una placa con otra tabla de particiones usa estas direcciones para otros datos. Comprobá la copia antes de grabar.
- No grabes una imagen de mando en una placa que controla servos.
- La ESP32-C5 tiene [sus propios pasos y opciones de reinicio](../video/firmware/README.md#español).

### Enlazar

Cada placa necesita una vez la frase de enlace ELRS de tu control remoto y tu dron.

1. En el navegador abrí **Radio**, elegí la placa, tocá **Conectar** y elegí su puerto. En Android tocá **Conectar por USB**.
2. Una placa sin perfil ofrece **Enlazar**. Escribí la misma frase, con sus mayúsculas y espacios: de 1 a 96 caracteres ASCII visibles.
3. Solo en la ESP8266, mantené apretado **FLASH** con la placa encendida al confirmar. Soltalo cuando aparezca **Perfil guardado**.

**Perfil guardado** confirma el guardado por USB. Las respuestas del dron se muestran por separado.

Las apps conservan un perfil existente y no guardan la frase. La placa guarda cuatro bytes derivados de ella, sin cifrar. Enlazar no cambia el control remoto ni el dron. Para encontrar o definir la frase, consultá la [vinculación de ExpressLRS](https://www.expresslrs.org/quick-start/binding/).

### Usar

- **Navegador:** ejecutá `node web/server.mjs` y abrí el panel de la [C6](http://127.0.0.1:8785/?lang=es&radio=c6), la [C3](http://127.0.0.1:8785/?mode=controls&lang=es&radio=c3) o la [ESP8266](http://127.0.0.1:8785/?lang=es&radio=esp8266) en Chrome o Edge de escritorio. El navegador arma solo en **Controles**, con una C3.
- **Android:** usá la [app](phone-apps.md#español).
- **Con video:** iniciá primero el video en vivo y después abrí **Radio**. El panel se desactiva mientras se reproduce una muestra o un archivo.

**Escuchar con la C6.** Encendé el control remoto, con el armado apagado y el gas abajo. El panel muestra los sticks y las llaves, y las respuestas del dron cuando está encendido.

**Manejar con la C3 o la ESP8266.**

1. Sacá las hélices, sujetá el dron y apagá su propio control remoto. Configurá el failsafe del dron y seguí la [guía de seguridad de Betaflight](https://betaflight.com/docs/wiki/guides/current/Safety). Dejá puesta la antena de video del dron y apuntale un ventilador. Dejá la batería desconectada.
2. Elegí un solo transmisor y confirmá las condiciones del banco.
3. Tocá **Iniciar desarmado** en el navegador o **Buscar el dron** en Android. Antes no se transmite nada. Conectá la batería del dron cuando la búsqueda esté en marcha.
4. Los sticks se habilitan cuando el dron responde. Al soltarlos vuelven al centro y el gas baja. **Con el dron armado en `DRIVE65`, el gas queda donde lo dejás.** La barra espaciadora lo baja y **Detener** termina la sesión.
5. Para armar en el navegador, tocá **ARM** o **R**. **Tocalo de nuevo para desarmar.** Hasta entonces los motores giran, también con el gas al mínimo y sin límite de tiempo.
6. Tocá **Detener** en el navegador o **Parar** en Android, esperá a que los motores se detengan y desconectá la batería. Cerrar el panel, ocultar la pestaña o abrir otra ventana también termina la sesión.

### Límites

| Dato | Valor |
| --- | --- |
| Enlace de radio | ExpressLRS 3.x, LoRa, 250 Hz, 2,4 GHz |
| Perfiles | Uno por placa |
| Sesión de escucha | 10 minutos |
| Sesión `BENCH65` en el navegador, y toda sesión con la ESP8266 | 10 minutos |
| Sesión `DRIVE65` de la ESP32-C3 | Sin límite de tiempo en el firmware. Termina tras 0,28 segundos sin comandos |
| Placas en Android | Una de cada tipo |
| Sticks, gas y armado | [Mando de banco](control.md#límites-de-seguridad) |

### Interfaz USB

115200 baudios, 8N1, un comando por línea. La C3, la C5 y la C6 tienen los mismos números USB, por eso las apps identifican primero el firmware.

| Placa | USB | Pregunta y respuesta |
| --- | --- | --- |
| ESP32-C3 | `303a:1001` | `CONTROLS?` → `CONTROLS 1` |
| ESP32-C6 | `303a:1001` | `ID?` → `C6MON 1 ESP32-C6 RX-ONLY ELRS3-250` |
| ESP8266 | `1a86:7523` | `ID?` → `ESPFPV 1 ESP8266 TX-BENCH 2` |

| Comando | Respuesta |
| --- | --- |
| `MODES?` | `MODES 3`: Angle, Horizon y Air. ESP32-C3. Un programa sin esta respuesta tiene Angle y Horizon, y arma solo en Angle |
| `AUXES?` | `AUXES 6`: AUX3 a AUX8 se mueven con [`BX`](control.md#comandos). ESP32-C3. Un programa sin esta respuesta termina la sesión con una línea `BX` |
| `ELRSUID?` | `ELRSUID SET` o `ELRSUID NONE`. El perfil nunca se envía |
| `ELRSPHRASE <frase>` | `OK` o `ERR`. Reemplaza el perfil. En la ESP8266, solo con **FLASH** apretado |
| `ELRSUID CLEAR` | `OK` o `ERR`. Borra el perfil. C3 y C6 |

Los demás comandos están en [Mando de banco](control.md#comandos) y [Monitor ESP32-C6](../radio/c6/README.md#comandos-usb). La configuración del CH340 sigue el [driver ch341 de Linux](https://github.com/torvalds/linux/blob/master/drivers/usb/serial/ch341.c) y [usb-serial-for-android](https://github.com/mik3y/usb-serial-for-android/blob/master/usbSerialForAndroid/src/main/java/com/hoho/android/usbserial/driver/Ch34xSerialDriver.java).

### Compilar y probar

| Placa | Necesita | Comando desde la raíz del repositorio | Resultado |
| --- | --- | --- | --- |
| ESP32-C3 | ESP-IDF 6.2, ESP-SDR con su submódulo esp-dsp | `./radio/firmware/build.sh` | `radio/firmware/build/` |
| ESP32-C6 | ESP-IDF 6.2, ESP-SDR | `./radio/c6/build.sh` | `radio/c6/build/` |
| ESP8266 | Arduino CLI, core `esp8266:esp8266@3.1.2` | `./radio/esp8266/build.sh` | `radio/esp8266/build/` |

[ESP-SDR](https://github.com/ESPARGOS/esp-sdr) es una copia Git que contiene la revisión de [upstream-commit.txt](../radio/firmware/upstream-commit.txt). Los scripts nunca abren un puerto. Las imágenes se compilaron con ESP-IDF en el commit `25fe69f9`.

```sh
git clone --recursive https://github.com/ESPARGOS/esp-sdr "$HOME/esp/esp-sdr"
. "$HOME/esp/esp-idf/export.sh"
export ESP_SDR="$HOME/esp/esp-sdr"
./radio/firmware/build.sh
./radio/c6/build.sh
./radio/esp8266/build.sh
```

`./radio/test.sh` necesita un compilador de C y C++, Node 20 y Python 3, y ninguna placa. Cubre el protocolo, los tiempos y la modulación de las dos placas de mando, sesiones de mando completas de las dos con un dron simulado, 300 comandos del navegador contra los dos firmwares y trece escenarios simulados de la C6. `--fast` omite los escenarios de la C6. Las pruebas del navegador están en la [guía del visor](../web/README.md#español).

Licencia: [GPL](../radio/LICENSE).

# esp-fpv · Radio por USB / USB radio

[Enlazar](#enlazar) · [Link](#link) · [Instalación / Installation](#firmware) · [Builds](#builds) · [Pruebas / Checks](#checks)

## Enlazar

Conectá una placa con el firmware correspondiente. Para recibir video a la vez usá una C5 aparte. Si probás el mando, dejá el AIR65 sujeto y sin hélices. Seguí las [precauciones de Betaflight](https://betaflight.com/docs/wiki/guides/current/Safety).

1. **Web**. Abrí [Radio](http://127.0.0.1:8785/?radio=c6) o tocá **Radio** en el visor. Elegí C6, C3 o ESP8266 y tocá **Conectar**. Elegí el puerto de esa placa. **Android**. Tocá **Conectar por USB** y aceptá el permiso de la placa. Si conectaste dos TX podés cambiar entre ellos antes de iniciar.
2. Cuando aparezca **Enlazar**, usá la misma frase de enlace ELRS que ya tiene tu equipo, respetando espacios y mayúsculas. Se aceptan de 1 a 96 caracteres ASCII visibles, incluidos espacios internos. Una frase compuesta solo de espacios se rechaza. **Solo en la ESP8266**, mantené presionado **FLASH** con la placa ya encendida al confirmar. Soltalo cuando aparezca **Perfil guardado**.
3. El perfil se guarda en la placa y se vuelve a consultar. La app conserva un perfil existente. Si desconocés la frase, revisá la [configuración original de ExpressLRS](https://www.expresslrs.org/quick-start/binding/). Esta operación configura la placa por USB y deja intactos el receptor y la LiteRadio.
4. **Para escuchar**, encendé la LiteRadio con el armado apagado y el gas abajo. Si la C6 detecta los sticks y sigue buscando al AIR65, todavía faltan respuestas del receptor. **Para transmitir**, apagá la LiteRadio. Confirmá el banco y elegí un solo TX. En la web pulsá **Iniciar desarmado**. Los sticks esperan las confirmaciones de radio. Tocá **Detener** para terminar.

```text
LiteRadio  ── ELRS 2,4 GHz ──►  AIR65
           ◄── telemetría ────
                    │ escucha
                    ▼
                 C6 RX ─── USB ─► esp-fpv

esp-fpv ── USB ──► C3 o ESP8266 ── ELRS ──► AIR65
        ◄────────────── telemetría ─────────┘

C5VRX ── USB de video ──► esp-fpv ◄── USB de radio ── placa elegida
```

El modo y la batería se actualizan cuando llegan tramas válidas, aunque el dron esté quieto. El tiempo junto al valor indica su antigüedad. Un guion significa que falta el dato o venció. Cero voltios es una lectura posible. Un perfil guardado no confirma por sí solo el enlace por aire.

## Link

Connect the board with its matching firmware. On desktop select **Radio**, choose the role and click **Connect**. Android checks connected boards after USB permission. Use **Connect via USB** for a CH340. With an empty profile store choose **Link** and enter the same ELRS phrase as your equipment. Keep capitalization and spacing. Only on a running ESP8266, hold **FLASH** while confirming, then release it. Both apps check the firmware and the empty profile before writing. They verify the result by reading the presence flag again. They do not overwrite an existing binding.

This is local setup for an existing model. It cannot put a remote receiver into bind mode or recover its phrase. Use [the ExpressLRS binding guide](https://www.expresslrs.org/quick-start/binding/) for the original radio and receiver. Keep USB connections and backups private. The apps do not persist the phrase. USB setup uses plaintext. The four model bytes remain in unencrypted NVS on C3/C6 or EEPROM emulation on ESP8266. Keep that in mind before sharing any flash dump.

For RX turn the LiteRadio on, arm off and throttle low. For bench TX remove the propellers, secure the AIR65, turn the LiteRadio off, select one TX and confirm the bench. Follow [Betaflight safety guidance](https://betaflight.com/docs/wiki/guides/current/Safety). USB profile confirmation and receiver replies are independent. The C6 never drives a model. The browser and the ESP8266 use disarmed controls only. Android retains the [original C3 bench limits](control.md).

## Firmware

Las direcciones son parte de cada imagen. El paquete incluye `firmware/manifest.json` y `SHA256SUMS`. Comprobá el modelo, el tamaño de flash y el puerto antes de escribir. Respaldá la flash completa en una ubicación privada, con una placa por vez. La instalación sustituye el firmware actual. Conservá las imágenes separadas y evitá el borrado completo. Si tenés otra tabla de particiones, verificá primero tu respaldo. No instales el TX en una placa que esté controlando servos.

Use a single, positively identified board and a private full-flash backup. This replaces the installed firmware. Do not erase the whole chip or combine the images across the reserved gaps. Different partition maps may use the same addresses for different purposes. The application does not auto-flash on USB connection.

| Target | Flash layout | Files relative to `firmware/` |
| --- | --- | --- |
| ESP32-C3 native USB, 2 MiB layout | `0x0000`, `0x8000`, `0x10000` | `esp32c3/bootloader.bin`, `esp32c3/partition-table.bin`, `esp32c3/esp_sdr.bin` |
| ESP32-C6 native USB, 4 MiB | `0x0000`, `0x8000`, `0x60000` | `esp32c6/bootloader.bin`, `esp32c6/partition-table.bin`, `esp32c6/c6_monitor.bin` |
| ESP8266EX, 4 MiB, 160 MHz | `0x0000` | `esp8266/esp-fpv-esp8266-tx.bin`, Arduino image with its boot code |

La C6 reserva desde `0x10000` hasta `0x5ffff` inclusive. No grabes la aplicación C3 en ese espacio. Ambas ESP32 conservan su zona NVS entre `0x9000` y `0xefff` con este mapa. La ESP8266 usa un solo archivo. El firmware USB de la C5 está en [c5vrx-groundstation](https://github.com/Ad4mk0/c5vrx-groundstation/tree/c435eda3d12a765e2ce785acdc9ee0de5af9a1b6/firmware/bin) y lleva su propio mapa.

### Comandos opcionales / Optional commands

En el directorio extraído, asigná `PORT` al puerto de tu placa. Cerrá cualquier visor serie. Con esptool 5 verificá la identidad y la copia antes de elegir **una sola** de las instrucciones de instalación. No hay que ejecutar las tres.

Use esptool 5 in the extracted directory. Set `PORT` to the correct serial port first. Close other USB clients. Verify the board and backup before running **only the matching** installation command.

```sh
shasum -a 256 -c SHA256SUMS
python3 -m esptool --port "${PORT:?Choose a USB port}" flash-id
umask 077
python3 -m esptool --port "$PORT" read-flash 0 ALL "$HOME/esp-fpv-backup-$(date +%Y%m%d-%H%M%S).bin"
```

**ESP32-C3 TX**

```sh
python3 -m esptool --chip esp32c3 --port "${PORT:?}" write-flash 0x0 firmware/esp32c3/bootloader.bin 0x8000 firmware/esp32c3/partition-table.bin 0x10000 firmware/esp32c3/esp_sdr.bin
```

**ESP32-C6 RX**

```sh
python3 -m esptool --chip esp32c6 --port "${PORT:?}" write-flash 0x0 firmware/esp32c6/bootloader.bin 0x8000 firmware/esp32c6/partition-table.bin 0x60000 firmware/esp32c6/c6_monitor.bin
```

**ESP8266 TX experimental**

```sh
python3 -m esptool --chip esp8266 --port "${PORT:?}" write-flash 0x0 firmware/esp8266/esp-fpv-esp8266-tx.bin
```

## USB and radio

| Board | USB and expected reply | Activity |
| --- | --- | --- |
| C3 | `303a:1001`, `CONTROLS 1` | `BENCH65 READY 2` after explicit start |
| ESP8266 | CH340 `1a86:7523`, `ESPFPV 1 ESP8266 TX-BENCH 2` | Same protocol with arming blocked in firmware |
| C6 | `303a:1001`, `C6MON 1 ESP32-C6 RX-ONLY ELRS3-250` | `WATCH 600` only after a confirmed profile |

All three use 115200 8N1. USB IDs alone cannot distinguish different firmware. Setup uses `ELRSUID?` and only offers the phrase field on `ELRSUID NONE`. The host sends `ELRSPHRASE` only after the user requests it and checks `ELRSUID SET` after a successful write. A trace must never contain the phrase. The CH340 support is scoped to the listed VID/PID. See the [Android CH34x driver](https://github.com/mik3y/usb-serial-for-android/blob/master/usbSerialForAndroid/src/main/java/com/hoho/android/usbserial/driver/Ch34xSerialDriver.java) and [Linux ch341](https://github.com/torvalds/linux/blob/master/drivers/usb/serial/ch341.c).

These profiles target ELRS 3.x LoRa at 250 Hz on 2.4 GHz. In the C6 monitor, channel readings expire after 450 ms. Replies expire after the larger of 1.7 s and six scheduled return opportunities. A valid mode or battery frame keeps its own age for 8–24 s only while replies continue. At a 1:64 [telemetry ratio](https://www.expresslrs.org/info/telem-bandwidth/), a return opportunity occurs every 256 ms. The individual field limit is then 16.384 s. Quality, mode and battery are separate readings.

The web TX sends neutral input first and requires a valid USB acknowledgement plus two matching recent link reports to unlock sticks. It sends `STOP` on close, blur or stale replies when the port is usable. The firmware has an independent 280 ms USB limit. A disconnected cable cannot carry a final command. Never rely on browser timing as a flight failsafe.

## Builds

Use ESP-IDF 6.2 for the ESP32 builds and a Git checkout of [ESP-SDR](https://github.com/ESPARGOS/esp-sdr/tree/3ab3b65bb62f2d9427ee33c2c3b627427e729294) with the matching esp-dsp submodule. The C3 build applies the local patch to a fresh archive. The C6 build selects the monitor target. ESP8266 uses Arduino CLI with core `esp8266:esp8266@3.1.2`. The build scripts never upload.

```sh
. "$HOME/esp/esp-idf/export.sh"
export ESP_SDR="$HOME/esp/esp-sdr"
./radio/firmware/build.sh
./radio/c6/build.sh
./radio/esp8266/build.sh
./radio/test.sh
```

## Checks

- `./radio/test.sh` runs the C3 and ESP8266 protocol, timing and modulation tests, 300 common USB command/acknowledgement comparisons, C3 digital loopback and 11 simulated C6 scenarios. `--fast` skips the C6 IQ scenarios.
- Browser tests exercise independent USB ports, simultaneous live video and radio fixtures, profile verification, disconnection, motionless telemetry and stop conditions in Chromium and WebKit. See [web checks](../web/README.md#reproduce-the-checks).
- Android unit and Robolectric tests run with `./android/build.sh`. The same signing certificate is required to update a previously installed debug APK.
- All current integration checks are simulated. The [C6 report](../radio/c6/README.en.md) includes earlier device observations. The [ESP8266 port](../radio/esp8266/README.md) still needs a physical CH340, timing, spectrum, link and telemetry check. No real range or RF performance is claimed.

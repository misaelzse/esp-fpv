# ESP8266 bench control

Second bench control of esp-fpv: ExpressLRS 3.x, LoRa at 250 Hz and 2.4 GHz, with the built-in radio of an ESP8266EX. It never arms the drone.

**Preview** · **Vista previa** · [English](#english) · [Español](#español)

> [!WARNING]
> **USE AT YOUR OWN RISK.** For bench use, without warranty of any kind. **Do not fly with it.** Remove the propellers, secure the drone, turn its own remote control off and use a single transmitter.
>
> **USALO BAJO TU PROPIO RIESGO.** Para uso en banco, sin garantía de ningún tipo. **No vueles con esto.** Sacá las hélices, sujetá el dron, apagá su propio control remoto y usá un solo transmisor.

## English

### Board

ESP8266EX with 4 MiB of flash, 160 MHz, a **FLASH** button on GPIO 0 and a CH340 USB adapter (`1a86:7523`).

| Function | State | Verified with |
| --- | --- | --- |
| Control session, telemetry and stops | [Preview](../../docs/usb-radio.md#status) | Simulated board and drone |

### Install and use

1. [Back up the board and write the image](../../docs/usb-radio.md#firmware).
2. Open **Radio → ESP8266 → Connect** in the [browser](http://127.0.0.1:8785/?lang=en&radio=esp8266), or **Connect via USB** in the [Android app](../../docs/phone-apps.md).
3. Press **Link** if the board has no profile, and enter the phrase of your remote control and drone. Hold **FLASH** while you confirm and release it afterwards.
4. Confirm the bench conditions and start. The radio is off before. **FLASH** ends the session.

The firmware and both apps keep arming off. The session ends after 0.28 seconds without a command and after 10 minutes. All limits and commands: [Bench control](../../docs/control.md).

The board stores four bytes derived from the phrase in emulated EEPROM, without encryption. Keep copies of the flash private.

### Build and test

Requires Arduino CLI and the core `esp8266:esp8266@3.1.2`. From the repository root:

```sh
./radio/esp8266/build.sh
./radio/test.sh --fast
```

The build uses the board options `esp8266:esp8266:generic:xtal=160,eesz=4M,ip=lm2f`, checks the header, the size and the identification of the image, and writes `radio/esp8266/build/esp-fpv-esp8266-tx.bin`. The image starts at address `0x0`. The script never opens a port.

### Sources and license

The sampler and the receiver are adapted from [esp32-s3-elrs-receiver by villimikko, f4dd4d6](https://github.com/villimikko/esp32-s3-elrs-receiver/tree/f4dd4d6b012d3644190cdb3b394516d156373984/firmware-esp8266). The packets, the limits and the telemetry are shared with the ESP32-C3. Authors and licenses: [NOTICE.receiver](NOTICE.receiver), [NOTICE.villimikko](NOTICE.villimikko) and [GPL](../LICENSE).

---

## Español

### Placa

ESP8266EX con 4 MiB de flash, 160 MHz, un botón **FLASH** en GPIO 0 y un adaptador USB CH340 (`1a86:7523`).

| Función | Estado | Verificado con |
| --- | --- | --- |
| Sesión de mando, telemetría y paradas | [Vista previa](../../docs/usb-radio.md#estado) | Placa y dron simulados |

### Instalar y usar

1. [Guardá una copia de la placa y grabá la imagen](../../docs/usb-radio.md#grabar-el-firmware).
2. Abrí **Radio → ESP8266 → Conectar** en el [navegador](http://127.0.0.1:8785/?lang=es&radio=esp8266), o **Conectar por USB** en la [app de Android](../../docs/phone-apps.md#español).
3. Tocá **Enlazar** si la placa no tiene perfil, y escribí la frase de tu control remoto y tu dron. Mantené apretado **FLASH** al confirmar y soltalo después.
4. Confirmá las condiciones del banco e iniciá. Antes, la radio está apagada. **FLASH** termina la sesión.

El firmware y las dos apps mantienen el armado apagado. La sesión termina a los 0,28 segundos sin comandos y a los 10 minutos. Todos los límites y comandos: [Mando de banco](../../docs/control.md#español).

La placa guarda cuatro bytes derivados de la frase en EEPROM emulada, sin cifrar. Tené las copias de la flash en un lugar privado.

### Compilar y probar

Requiere Arduino CLI y el core `esp8266:esp8266@3.1.2`. Desde la raíz del repositorio:

```sh
./radio/esp8266/build.sh
./radio/test.sh --fast
```

La compilación usa las opciones de placa `esp8266:esp8266:generic:xtal=160,eesz=4M,ip=lm2f`, comprueba el encabezado, el tamaño y la identificación de la imagen, y escribe `radio/esp8266/build/esp-fpv-esp8266-tx.bin`. La imagen empieza en la dirección `0x0`. El script nunca abre un puerto.

### Fuentes y licencia

El muestreador y el receptor están adaptados de [esp32-s3-elrs-receiver de villimikko, f4dd4d6](https://github.com/villimikko/esp32-s3-elrs-receiver/tree/f4dd4d6b012d3644190cdb3b394516d156373984/firmware-esp8266). Los paquetes, los límites y la telemetría son los mismos que en la ESP32-C3. Autores y licencias: [NOTICE.receiver](NOTICE.receiver), [NOTICE.villimikko](NOTICE.villimikko) y [GPL](../LICENSE).

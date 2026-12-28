# ESP8266 TX · esp-fpv

[Instalar y enlazar / Install and link](../../docs/usb-radio.md)

## Español

Opción experimental de mando para banco con ELRS 3.x, LoRa a 250 Hz en 2,4 GHz. Requiere un ESP8266EX con flash de 4 MiB, CPU de 160 MHz, acceso a **FLASH** (GPIO 0) y un CH340 que se presente por USB como `1a86:7523`. El chip usa su propia radio. Para video de 5,8 GHz hace falta una C5 con el firmware de video o una capturadora.

Con la placa ya encendida, elegí **Radio → ESP8266 → Conectar** en la web. En Android, **Conectar por USB**. Si aparece **Enlazar**, usá la misma frase ELRS que tu modelo y mantené presionado **FLASH** al confirmar. Soltalo después de guardar. La frase se procesa localmente y solo se guarda el perfil en EEPROM emulada. La app conserva el perfil existente.

Las dos interfaces y el firmware bloquean el armado en esta placa. Para probar, dejá la LiteRadio apagada, el equipo sujeto y sin hélices. La conexión del puerto por sí sola no arranca una prueba. Aunque se reciban respuestas del USB, el enlace de radio necesita pruebas físicas con el modelo. **No se validaron en hardware el tiempo de los pulsos, la emisión ni la recepción del retorno de este port.**

## English

A bench-only alternative to the ESP32-C3 with an ESP8266EX, 4 MiB flash, 160 MHz CPU and CH340 `1a86:7523`. This target implements ELRS 3.x LoRa 250 Hz at 2.4 GHz using the onboard radio. Use a separate video device. Both the app and firmware keep arming disabled.

Build with Arduino CLI and the ESP8266 3.1.2 core. From the repository root run `./radio/esp8266/build.sh`. It stages only the required shared sources, compiles for `esp8266:esp8266:generic:xtal=160,eesz=4M,ip=lm2f` and checks the image header, size and identity. The single Arduino image `build/esp-fpv-esp8266-tx.bin` inside this directory starts at offset zero. No upload is performed. Use the [firmware guide](../../docs/usb-radio.md#firmware).

Use **Link** only if the board has no saved profile. Hold **FLASH** during save on the running board. Release it before starting. The local profile uses EEPROM tag `0xe3` and bytes 1–4. FLASH during an active test, a missing USB heartbeat for 280 ms or the 600 s session limit stops the session. The application also checks acknowledgements and link telemetry. Simulated packets and software IQ checks do not verify an over-the-air link, timing, range or emitted spectrum.

## Sources

The receiver and sampling routines are adapted from [villimikko, f4dd4d6](https://github.com/villimikko/esp32-s3-elrs-receiver/tree/f4dd4d6b012d3644190cdb3b394516d156373984/firmware-esp8266) and the earlier local ELRS 3.x RX port. [NOTICE.receiver](NOTICE.receiver) describes that earlier receiver. The current TX uses its own scheduler and disarmed bench adapter with shared C3 packet and telemetry code. See [NOTICE.villimikko](NOTICE.villimikko) and [GPL](../LICENSE).

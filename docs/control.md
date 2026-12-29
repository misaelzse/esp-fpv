# Bench control

Reference of the control firmware for the ESP32-C3 and the ESP8266: limits, states and commands.

**Preview** · **Vista previa** · [English](#english) · [Español](#español) · [Install and link](usb-radio.md)

> [!WARNING]
> **USE AT YOUR OWN RISK.** The motors can turn. For bench use, without warranty of any kind. **Do not fly with it.** Remove the propellers, secure the drone, turn its own remote control off and use a single transmitter.
>
> **USALO BAJO TU PROPIO RIESGO.** Los motores pueden girar. Para uso en banco, sin garantía de ningún tipo. **No vueles con esto.** Sacá las hélices, sujetá el dron, apagá su propio control remoto y usá un solo transmisor.

## English

### Boards and apps

| | ESP32-C3 | ESP8266 |
| --- | --- | --- |
| Browser | Sticks and mode, arming off | Sticks and mode, arming off |
| [Android](phone-apps.md) | Sticks, mode and arming | Sticks and mode, arming off |
| Physical stop | **BOOT** | **FLASH** |
| State | [Preview](usb-radio.md#status) | [Preview](usb-radio.md#status) |
| Verified with | Simulated board and drone. An earlier build armed a BETAFPV Air65 for 2 seconds | Simulated board and drone |

The board transmits nothing until the person confirms the bench conditions and starts the session. Each session needs a new confirmation. The drone needs a configured failsafe, because it sees every stop as a remote control that is turned off.

### Safety limits

The board applies these limits by itself, whatever the app sends.

| Limit | Value |
| --- | --- |
| Roll, pitch and yaw | 1300 to 1700 µs |
| Throttle | 1000 to 1193 µs |
| Longest silence of the app | 0.28 seconds, then the session ends |
| Press before arming | 0.7 seconds |
| Time armed | 2 seconds per press |
| Sticks while arming | Centered, throttle at minimum |
| Rest after arming | 0.6 seconds and a disarmed report of the drone |
| Session on the ESP8266 | 10 minutes |

The ESP32-C3 asks the drone to arm only if all of this is true:

- Link quality of 60 % or better.
- Betaflight reports Angle mode, disarmed and ready, in the last 1.6 seconds.
- Two battery readings in a row, at most 2.4 seconds apart, show one cell from 3.5 to 4.4 V or a drone without battery on USB power.
- The sticks have been at rest for 0.3 seconds.

The ESP8266 ends the session if a command asks to arm.

### States

| State | Radio of the board | Begins with |
| --- | --- | --- |
| Ready | Off | `BENCH65 READY 2` |
| Searching | Sends centered sticks | The first `B2` command |
| Linked | Sends the sticks of the app | Two link reports of the paired drone |
| Holding | Sends centered sticks | A press of **Arm** with every check passed |
| Arming | Sends centered sticks and the arm switch | 0.7 seconds of press |
| Releasing | Sends centered sticks | Release, 2 seconds or a failed check. Ends when the button is free and the drone reports disarmed |
| Ended | Off. The ESP32-C3 first sends centered sticks for 0.24 seconds | `BEND` |

### What ends a session

| By | Reason |
| --- | --- |
| Board | `STOP`, an invalid command or 0.28 seconds without a command |
| Board | Lost link, or a failsafe reported by the drone |
| Board | **BOOT** on the ESP32-C3, **FLASH** on the ESP8266 |
| ESP8266 | 10 minutes, an armed drone, a drone of another profile or four missed packets in a row |
| App | **Stop**, closing the panel or the app, hiding the tab or another window in front |
| App | An answer of the board that is late or does not match the command |
| Browser | No drone in 20 seconds, 10 minutes, or an armed drone |
| Android | No drone in 45 seconds, or a screen that does not respond for 0.25 seconds |
| Android | A drone that arms without being asked, or stays armed 1.6 seconds after the release |

### Commands

115200 baud, one command per line. Each command waits for its answer. The first one is centered and arrives within 0.28 seconds of `BENCH65 READY 2`.

```text
app    BENCH65
board  BENCH65 READY 2
app    B2 00001 1500 1500 1500 1000 0 0
board  BA2 1 0 0 0 link 0
app    STOP
board  BEND 960 12 0 60 51
```

| Line | Fields |
| --- | --- |
| `BENCH65` | Starts a session. `ERR bench` without a link profile |
| `B2` | Number, roll, pitch, yaw, throttle, Horizon, arm. The number goes up by one from `00001` to `99999` |
| `BA2` | Number, linked, holding, arming, reason, milliseconds of press |
| `STOP` | Ends the session |
| `BEND` | Packets sent, sync packets, missed packets, listening windows, valid replies |

| Reason in `BA2` | What arming waits for |
| --- | --- |
| `ready` | Nothing |
| `link` | Fresh replies of the paired drone and 60 % of quality |
| `disarm` | A disarmed report of the drone |
| `settle` | The rest after the last attempt |
| `center` | Sticks at rest |
| `mode` | Angle mode, disarmed and ready |
| `power` | Two valid battery readings |
| `slow` | Release of the button after a pause of 0.19 seconds between commands |
| `limit` | Release of the button after 2 seconds |

### Telemetry

The board listens in one of every 16 packet slots and sends each valid reply over USB. A value disappears from the app when it expires.

| Line | Fields | Expires after |
| --- | --- | ---: |
| `BL` | Replies, RSSI of both antennas, quality in %, SNR, 1 for the paired model | 1.66 s |
| `BR` | Replies | |
| `BF` | Flight mode. Ending `*` disarmed and ready, `!` blocked, `?` waiting for GPS, none armed. `!FS!` is failsafe | 1.6 s |
| `BS` | Number and bit mask of the reasons not to arm | |
| `BB` | Volts × 10, amperes × 10, mAh, percent | 2.4 s |
| `BV` | Cells, volts × 100, amperes × 100, mAh | 2.4 s |
| `BI` | Roll, pitch and yaw in radians × 10,000 | 1.2 s |
| `BD`, `BM` | Diagnostic counters of the ESP32-C3 | |

### Tests

`./radio/test.sh --fast` runs the rules of both firmwares and the commands of the browser on a computer. `./android/build.sh` runs the session of the app against a simulated board and drone.

---

## Español

### Placas y apps

| | ESP32-C3 | ESP8266 |
| --- | --- | --- |
| Navegador | Sticks y modo, sin armado | Sticks y modo, sin armado |
| [Android](phone-apps.md#español) | Sticks, modo y armado | Sticks y modo, sin armado |
| Parada física | **BOOT** | **FLASH** |
| Estado | [Vista previa](usb-radio.md#estado) | [Vista previa](usb-radio.md#estado) |
| Verificado con | Placa y dron simulados. Una versión anterior armó un BETAFPV Air65 durante 2 segundos | Placa y dron simulados |

La placa no transmite nada hasta que la persona confirma las condiciones del banco e inicia la sesión. Cada sesión necesita una confirmación nueva. El dron necesita el failsafe configurado, porque ve cada parada como un control remoto que se apaga.

### Límites de seguridad

La placa aplica estos límites por sí misma, mande lo que mande la app.

| Límite | Valor |
| --- | --- |
| Alabeo, cabeceo y giro | 1300 a 1700 µs |
| Gas | 1000 a 1193 µs |
| Silencio máximo de la app | 0,28 segundos, después termina la sesión |
| Pulsación antes de armar | 0,7 segundos |
| Tiempo armado | 2 segundos por pulsación |
| Sticks al armar | Centrados, gas al mínimo |
| Reposo después de armar | 0,6 segundos y un informe de desarmado del dron |
| Sesión en la ESP8266 | 10 minutos |

La ESP32-C3 le pide al dron que arme solo si se cumple todo esto:

- Calidad de enlace de 60 % o más.
- Betaflight informa modo Angle, desarmado y listo, en los últimos 1,6 segundos.
- Dos lecturas de batería seguidas, separadas por 2,4 segundos como máximo, muestran una celda de 3,5 a 4,4 V o un dron sin batería alimentado por USB.
- Los sticks llevan 0,3 segundos en reposo.

La ESP8266 termina la sesión si un comando pide armar.

### Estados

| Estado | Radio de la placa | Empieza con |
| --- | --- | --- |
| Lista | Apagada | `BENCH65 READY 2` |
| Buscando | Manda sticks centrados | El primer comando `B2` |
| Enlazada | Manda los sticks de la app | Dos informes de enlace del dron vinculado |
| Pulsando | Manda sticks centrados | Una pulsación de **Armar** con todas las condiciones cumplidas |
| Armando | Manda sticks centrados y la llave de armado | 0,7 segundos de pulsación |
| Soltando | Manda sticks centrados | Al soltar, a los 2 segundos o si falla una condición. Termina con el botón suelto y el informe de desarmado del dron |
| Terminada | Apagada. La ESP32-C3 manda antes sticks centrados durante 0,24 segundos | `BEND` |

### Qué termina una sesión

| Quién | Motivo |
| --- | --- |
| Placa | `STOP`, un comando inválido o 0,28 segundos sin comandos |
| Placa | Enlace perdido, o failsafe informado por el dron |
| Placa | **BOOT** en la ESP32-C3, **FLASH** en la ESP8266 |
| ESP8266 | 10 minutos, un dron armado, un dron de otro perfil o cuatro paquetes perdidos seguidos |
| App | **Detener** o **Parar**, cerrar el panel o la app, ocultar la pestaña u otra ventana delante |
| App | Una respuesta de la placa que llega tarde o no corresponde al comando |
| Navegador | Ningún dron en 20 segundos, 10 minutos, o un dron armado |
| Android | Ningún dron en 45 segundos, o una pantalla que no responde durante 0,25 segundos |
| Android | Un dron que arma sin que se lo pidan, o sigue armado 1,6 segundos después de soltar |

### Comandos

115200 baudios, un comando por línea. Cada comando espera su respuesta. El primero va centrado y llega dentro de los 0,28 segundos posteriores a `BENCH65 READY 2`.

```text
app    BENCH65
placa  BENCH65 READY 2
app    B2 00001 1500 1500 1500 1000 0 0
placa  BA2 1 0 0 0 link 0
app    STOP
placa  BEND 960 12 0 60 51
```

| Línea | Campos |
| --- | --- |
| `BENCH65` | Inicia una sesión. `ERR bench` sin perfil de enlace |
| `B2` | Número, alabeo, cabeceo, giro, gas, Horizon, armado. El número sube de a uno, de `00001` a `99999` |
| `BA2` | Número, enlazado, pulsando, armando, motivo, milisegundos de pulsación |
| `STOP` | Termina la sesión |
| `BEND` | Paquetes enviados, paquetes de sincronía, paquetes perdidos, ventanas de escucha, respuestas válidas |

| Motivo en `BA2` | Qué falta para armar |
| --- | --- |
| `ready` | Nada |
| `link` | Respuestas recientes del dron vinculado y 60 % de calidad |
| `disarm` | Un informe de desarmado del dron |
| `settle` | El reposo después del último intento |
| `center` | Sticks en reposo |
| `mode` | Modo Angle, desarmado y listo |
| `power` | Dos lecturas válidas de batería |
| `slow` | Soltar el botón, después de una pausa de 0,19 segundos entre comandos |
| `limit` | Soltar el botón, después de 2 segundos |

### Telemetría

La placa escucha en uno de cada 16 turnos de paquete y manda cada respuesta válida por USB. Un valor desaparece de la app cuando vence.

| Línea | Campos | Vence a los |
| --- | --- | ---: |
| `BL` | Respuestas, RSSI de las dos antenas, calidad en %, SNR, 1 si es el modelo vinculado | 1,66 s |
| `BR` | Respuestas | |
| `BF` | Modo de vuelo. Al final, `*` desarmado y listo, `!` bloqueado, `?` esperando GPS, nada armado. `!FS!` es failsafe | 1,6 s |
| `BS` | Cantidad y máscara de bits de los motivos para no armar | |
| `BB` | Voltios × 10, amperios × 10, mAh, porcentaje | 2,4 s |
| `BV` | Celdas, voltios × 100, amperios × 100, mAh | 2,4 s |
| `BI` | Alabeo, cabeceo y giro en radianes × 10.000 | 1,2 s |
| `BD`, `BM` | Contadores de diagnóstico de la ESP32-C3 | |

### Pruebas

`./radio/test.sh --fast` ejecuta en una computadora las reglas de los dos firmwares y los comandos del navegador. `./android/build.sh` ejecuta la sesión de la app contra una placa y un dron simulados.

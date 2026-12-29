# Bench control

Reference of the control firmware for the ESP32-C3 and the ESP8266: limits, states and commands.

**Experimental** · [English](#english) · [Español](#español) · [Install and link](usb-radio.md)

> [!WARNING]
> **USE AT YOUR OWN RISK.** The motors can turn. For bench use, without warranty of any kind. **Do not fly with it.** Remove the propellers, secure the drone, turn its own remote control off and use a single transmitter.
>
> **USALO BAJO TU PROPIO RIESGO.** Los motores pueden girar. Para uso en banco, sin garantía de ningún tipo. **No vueles con esto.** Sacá las hélices, sujetá el dron, apagá su propio control remoto y usá un solo transmisor.

## English

### Boards and apps

| | ESP32-C3 | ESP8266 |
| --- | --- | --- |
| Browser | Sticks, mode and arming | Sticks and mode, arming off |
| [Android](phone-apps.md) | Sticks, mode and arming | Sticks and mode, arming off |
| Sessions | `BENCH65`, `DRIVE65` | `BENCH65` |
| Physical stop | **BOOT** | **FLASH** |
| State | [Experimental](usb-radio.md#status) | [Preview](usb-radio.md#status) |
| Verified with | `DRIVE65`: BETAFPV Air75. `BENCH65`: simulated board and drone, and the Air75 with an earlier build | Simulated board and drone |

| Session | Arming | Sticks while armed | State | Verified with |
| --- | --- | --- | --- | --- |
| `BENCH65` | A button that is held, for 2 seconds at most | Centered | Preview | Simulated board and drone |
| `DRIVE65` | A switch on the screen, without a time limit | Free | Experimental | BETAFPV Air75: arming, throttle and disarming on a bench |

In a `DRIVE65` session the motors turn for as long as the switch is on. No button of the board takes part in arming. **BOOT** stops both kinds of session.

The board transmits nothing until the person confirms the bench conditions and starts the session. Each session needs a new confirmation. The drone needs a configured failsafe, because it sees every stop as a remote control that is turned off. The same holds when the board is unplugged or resets: nothing disarms the drone then except its own failsafe.

### Safety limits

The board applies these limits by itself, whatever the app sends.

| Limit | `BENCH65` | `DRIVE65` |
| --- | --- | --- |
| Roll, pitch and yaw | 1300 to 1700 µs | 1000 to 2000 µs |
| Throttle | 1000 to 1193 µs | 1000 µs to the highest value of the session. The page asks for 1200, which is 20 %. The board accepts 1100 to 2000 from another program |
| Longest silence of the app | 0.28 seconds, then the session ends | 0.28 seconds, then the session ends |
| Request before arming | 0.7 seconds of press | 0.3 seconds with the switch on, without a pause of 0.19 seconds in the commands |
| Time armed | 2 seconds per press | Until the switch goes off |
| Sticks while arming | Centered, throttle at minimum, in Angle | Centered, throttle at minimum, in any mode, until the drone reports armed |
| Longest wait for a drone that reports armed | The 2 seconds of the press | 2 seconds |
| Rest after arming | 0.6 seconds and a disarmed report of the drone | A disarmed report of the drone, 0.3 seconds or more after the switch goes off |
| Lost link | 0.35 seconds without a reply, or 1.66 seconds without a link report | 1 second without a reply |
| Session on the ESP8266 | 10 minutes | Not available |

A link report with 0 % of quality or of another model is a lost link too.

The ESP32-C3 asks the drone to arm only if all of this is true:

- Link quality of 60 % or better, a reply in the last 0.35 seconds and a link report in the last 1.66 seconds.
- Betaflight reports disarmed and ready in the last 1.6 seconds, and no reason against arming. The mode is Angle in `BENCH65`, and Angle, Horizon, Acro or Air in `DRIVE65`.
- Two battery readings in a row, at most 2.4 seconds apart, show one cell from 3.5 to 4.4 V or a drone without battery on USB power.
- The sticks have been at rest for 0.3 seconds.

The ESP8266 ends the session if a command asks to arm.

### The arm switch of `DRIVE65`

| Event | Arm channel | Sticks |
| --- | --- | --- |
| The session starts | Low | Free. Throttle at minimum until the drone reports disarmed |
| Switch on, every condition met | High after 0.3 seconds | Centered |
| The drone reports armed | High | Free, in every mode |
| Switch off | Low in the next packet | Free. Throttle at minimum from the same packet on, until the app lowers its own and the drone reports disarmed |
| A condition fails, or a stick moves before the drone reports armed | Low in the next packet | As with the switch off |
| The drone does not report armed in 2 seconds | Low in the next packet | As with the switch off |
| The drone disarms by itself | Low in the next packet | As with the switch off |

After a refusal the session goes on, and the switch has to go off before the drone can arm again. Each arming needs every condition. A pause of 0.19 seconds in the commands before the arm channel is high starts the 0.3 seconds again. While the drone is armed, a weak signal, a low battery, late reports or a pause of the app shorter than 0.28 seconds do not disarm it.

### States of `BENCH65`

| State | Radio of the board | Begins with |
| --- | --- | --- |
| Ready | Off | `BENCH65 READY 2` |
| Searching | Sends centered sticks | The first `B2` command |
| Linked | Sends the sticks of the app | Two link reports of the paired drone |
| Holding | Sends centered sticks | A press of **Arm** with every check passed |
| Arming | Sends centered sticks and the arm switch | 0.7 seconds of press |
| Releasing | Sends centered sticks | Release, 2 seconds or a failed check. Ends when the button is free and the drone reports disarmed |
| Ended | Off | `BEND` |

### What ends a session

Both kinds of session end in the same way. If the arm channel was high in the last 0.24 seconds, the ESP32-C3 sends it low, with centered sticks and throttle at minimum, until that time is over. Then the radio is silent.

| By | Reason |
| --- | --- |
| Board | `STOP`, an invalid command or 0.28 seconds without a command |
| Board | Lost link, or a failsafe reported by the drone |
| Board | **BOOT** on the ESP32-C3, **FLASH** on the ESP8266 |
| ESP8266 | 10 minutes, an armed drone, a drone of another profile or four missed packets in a row |
| App | **Stop**, closing the panel or the app, hiding the tab or another window in front |
| App | An answer of the board that is late or does not match the command |
| Browser | No drone in 60 seconds. In `BENCH65`, 10 minutes or an armed drone |
| Browser | In `DRIVE65`, a drone that arms without being asked, or reports armed 1.6 seconds after the switch goes off |
| Android | No drone in 45 seconds, or a screen that does not respond for 0.25 seconds |
| Android | A drone that arms without being asked, or stays armed 1.6 seconds after the release |

### Commands

115200 baud, one command per line. Each command waits for its answer. The first one arrives within 0.28 seconds of `BENCH65 READY 2` or `DRIVE65 READY 1`. In `BENCH65` it is centered.

```text
app    BENCH65
board  BENCH65 READY 2
app    B2 00001 1500 1500 1500 1000 0 0
board  BA2 1 0 0 0 link 0
app    STOP
board  BEND 960 12 0 60 51
```

```text
app    DRIVE65 1700
board  DRIVE65 READY 1
app    B2 00001 1500 1500 1500 1000 0 0
board  BA2 1 0 0 0 link 0
app    B2 00151 1500 1500 1500 1000 0 1
board  BA2 151 1 1 0 ready 0
app    B2 00180 1620 1480 1500 1350 0 1
board  BA2 180 1 1 1 armed 1160
app    B2 00181 1620 1480 1500 1350 0 0
board  BA2 181 1 0 0 disarm 0
```

| Line | Fields |
| --- | --- |
| `BENCH65` | Starts a session. `ERR bench` without a link profile |
| `DRIVE65` | Starts a session. The highest throttle, `1100` to `2000`. `ERR bench` without a link profile or with another number |
| `B2` | Number, roll, pitch, yaw, throttle, mode, arm. The mode is `0` for Angle, `1` for Horizon and, in `DRIVE65`, `2` for Air: AUX2 low, middle or high. Another value ends the session. The number goes up by one from `00001` to `99999`. In `DRIVE65`, `00001` follows |
| `BX` | AUX3 to AUX8, each `0`, `1` or `2` for low, middle or high, as in `BX 0 2 0 0 0 1`. Only in `DRIVE65`. It has no answer and does not keep the session alive. They begin low, and a wrong line ends the session |
| `BA2` | Number, linked, asking to arm, arm channel high, reason, milliseconds since the request |
| `STOP` | Ends the session |
| `BEND` | Packets sent, sync packets, missed packets, listening windows, valid replies |

| Reason in `BA2` | What arming waits for |
| --- | --- |
| `ready` | Nothing. With the arm channel high, the report of an armed drone |
| `armed` | Nothing. The drone reports armed and the sticks are free. Only in `DRIVE65` |
| `link` | Fresh replies of the paired drone and 60 % of quality |
| `disarm` | A disarmed report of the drone. With the switch on in `DRIVE65`, the drone disarmed by itself |
| `settle` | The rest after the last attempt. Only in `BENCH65` |
| `center` | Sticks at rest. In `BENCH65`, Angle too |
| `mode` | A report of the drone, disarmed and ready. In `BENCH65`, in Angle mode |
| `power` | Two valid battery readings |
| `slow` | Release of the button after a pause of 0.19 seconds between commands. Only in `BENCH65` |
| `limit` | Release of the button after 2 seconds. In `DRIVE65`, of the switch, because the drone did not report armed |

A stick of `DRIVE65` arrives at the flight controller as from an ExpressLRS transmitter: 1000, 1500 and 2000 µs are 191, 992 and 1792 in CRSF.

### Switches

| Channel | In the app | In a session |
| --- | --- | --- |
| AUX1 | Arm switch | Low until every condition is met |
| AUX2 | Flight mode | Low, middle or high |
| AUX3 to AUX8 | Two or three positions each | Free, also while the drone is armed. Only in `DRIVE65` |

The Modes tab of Betaflight decides what each channel does: beeper, turtle mode, LEDs or blackbox, for example. A switch arrives within 40 ms.

### Telemetry

The board listens in one of every 16 packet slots and sends each valid reply over USB. A value disappears from the app when it expires.

| Line | Fields | Expires after |
| --- | --- | ---: |
| `BL` | Replies, RSSI of both antennas, quality in %, SNR, 1 for the paired model | 1.66 s |
| `BR` | Replies | |
| `BF` | Flight mode. Ending `*` disarmed and ready, `!` blocked, `?` waiting for GPS, none armed. `!FS!` is failsafe | 1.6 s |
| `BS` | Number and bit mask of the reasons not to arm | |
| `BT` | Temperature of the flight controller's processor in °C and its load in %. Betaflight 4.5 or newer. Every 4 seconds in `DRIVE65`, every 8 while the drone is armed | 20 s |
| `BB` | Volts × 10, amperes × 10, mAh, percent | 2.4 s |
| `BV` | Cells, volts × 100, amperes × 100, mAh | 2.4 s |
| `BI` | Roll, pitch and yaw in radians × 10,000 | 1.2 s |
| `BD`, `BM` | Diagnostic counters of the ESP32-C3 | |

### Tests

`./radio/test.sh --fast` runs the rules of both firmwares, the commands of the browser and whole sessions with a simulated board and drone on a computer. The sessions of `DRIVE65` decode every packet and cover arming, flying, each refusal and each end, also with 10 and 20 % of the packets lost and with pauses of the app. 600 random sessions and 83 minutes with the drone armed check when the arm channel and the throttle may be up. `./android/build.sh` runs the session of the app against a simulated board and drone.

---

## Español

### Placas y apps

| | ESP32-C3 | ESP8266 |
| --- | --- | --- |
| Navegador | Sticks, modo y armado | Sticks y modo, sin armado |
| [Android](phone-apps.md#español) | Sticks, modo y armado | Sticks y modo, sin armado |
| Sesiones | `BENCH65`, `DRIVE65` | `BENCH65` |
| Parada física | **BOOT** | **FLASH** |
| Estado | [Experimental](usb-radio.md#estado) | [Vista previa](usb-radio.md#estado) |
| Verificado con | `DRIVE65`: BETAFPV Air75. `BENCH65`: placa y dron simulados, y el Air75 con una versión anterior | Placa y dron simulados |

| Sesión | Armado | Sticks con el dron armado | Estado | Verificado con |
| --- | --- | --- | --- | --- |
| `BENCH65` | Un botón que se mantiene apretado, 2 segundos como máximo | Centrados | Vista previa | Placa y dron simulados |
| `DRIVE65` | Una llave en la pantalla, sin límite de tiempo | Libres | Experimental | BETAFPV Air75: armado, gas y desarmado en banco |

En una sesión `DRIVE65` los motores giran mientras la llave está arriba. Ningún botón de la placa interviene en el armado. **BOOT** detiene los dos tipos de sesión.

La placa no transmite nada hasta que la persona confirma las condiciones del banco e inicia la sesión. Cada sesión necesita una confirmación nueva. El dron necesita el failsafe configurado, porque ve cada parada como un control remoto que se apaga. Lo mismo pasa si la placa se desconecta o se reinicia: en ese caso solo el failsafe desarma al dron.

### Límites de seguridad

La placa aplica estos límites por sí misma, mande lo que mande la app.

| Límite | `BENCH65` | `DRIVE65` |
| --- | --- | --- |
| Alabeo, cabeceo y giro | 1300 a 1700 µs | 1000 a 2000 µs |
| Gas | 1000 a 1193 µs | 1000 µs hasta el máximo de la sesión. La página pide 1200, que es el 20 %. La placa acepta de 1100 a 2000 de otro programa |
| Silencio máximo de la app | 0,28 segundos, después termina la sesión | 0,28 segundos, después termina la sesión |
| Pedido antes de armar | 0,7 segundos de pulsación | 0,3 segundos con la llave arriba, sin una pausa de 0,19 segundos en los comandos |
| Tiempo armado | 2 segundos por pulsación | Hasta que bajás la llave |
| Sticks al armar | Centrados, gas al mínimo, en Angle | Centrados, gas al mínimo, en cualquier modo, hasta que el dron informa que armó |
| Espera máxima del informe de armado | Los 2 segundos de la pulsación | 2 segundos |
| Reposo después de armar | 0,6 segundos y un informe de desarmado del dron | Un informe de desarmado del dron, 0,3 segundos o más después de bajar la llave |
| Enlace perdido | 0,35 segundos sin respuestas, o 1,66 segundos sin un informe de enlace | 1 segundo sin respuestas |
| Sesión en la ESP8266 | 10 minutos | No disponible |

Un informe de enlace con 0 % de calidad o de otro modelo también es un enlace perdido.

La ESP32-C3 le pide al dron que arme solo si se cumple todo esto:

- Calidad de enlace de 60 % o más, una respuesta en los últimos 0,35 segundos y un informe de enlace en los últimos 1,66 segundos.
- Betaflight informa desarmado y listo en los últimos 1,6 segundos, y ningún motivo para no armar. El modo es Angle en `BENCH65`, y Angle, Horizon, Acro o Air en `DRIVE65`.
- Dos lecturas de batería seguidas, separadas por 2,4 segundos como máximo, muestran una celda de 3,5 a 4,4 V o un dron sin batería alimentado por USB.
- Los sticks llevan 0,3 segundos en reposo.

La ESP8266 termina la sesión si un comando pide armar.

### La llave de armado de `DRIVE65`

| Situación | Canal de armado | Sticks |
| --- | --- | --- |
| Empieza la sesión | Bajo | Libres. Gas al mínimo hasta que el dron informa que está desarmado |
| Subís la llave y se cumplen todas las condiciones | Alto a los 0,3 segundos | Centrados |
| El dron informa que armó | Alto | Libres, en todos los modos |
| Bajás la llave | Bajo en el paquete siguiente | Libres. Gas al mínimo desde ese mismo paquete, hasta que la app baja el suyo y el dron informa que está desarmado |
| Falla una condición, o se mueve un stick antes de que el dron informe que armó | Bajo en el paquete siguiente | Como al bajar la llave |
| El dron no informa que armó en 2 segundos | Bajo en el paquete siguiente | Como al bajar la llave |
| El dron se desarma solo | Bajo en el paquete siguiente | Como al bajar la llave |

Después de un rechazo la sesión sigue, y tenés que bajar la llave para que el dron pueda volver a armar. Cada armado necesita todas las condiciones. Una pausa de 0,19 segundos en los comandos antes de que suba el canal de armado vuelve a empezar los 0,3 segundos. Con el dron armado, una señal débil, una batería baja, informes atrasados o una pausa de la app de menos de 0,28 segundos no lo desarman.

### Estados de `BENCH65`

| Estado | Radio de la placa | Empieza con |
| --- | --- | --- |
| Lista | Apagada | `BENCH65 READY 2` |
| Buscando | Manda sticks centrados | El primer comando `B2` |
| Enlazada | Manda los sticks de la app | Dos informes de enlace del dron vinculado |
| Pulsando | Manda sticks centrados | Una pulsación de **Armar** con todas las condiciones cumplidas |
| Armando | Manda sticks centrados y la llave de armado | 0,7 segundos de pulsación |
| Soltando | Manda sticks centrados | Al soltar, a los 2 segundos o si falla una condición. Termina con el botón suelto y el informe de desarmado del dron |
| Terminada | Apagada | `BEND` |

### Qué termina una sesión

Los dos tipos de sesión terminan de la misma manera. Si el canal de armado estuvo alto en los últimos 0,24 segundos, la ESP32-C3 lo manda bajo, con sticks centrados y gas al mínimo, hasta que pasa ese tiempo. Después la radio queda en silencio.

| Quién | Motivo |
| --- | --- |
| Placa | `STOP`, un comando inválido o 0,28 segundos sin comandos |
| Placa | Enlace perdido, o failsafe informado por el dron |
| Placa | **BOOT** en la ESP32-C3, **FLASH** en la ESP8266 |
| ESP8266 | 10 minutos, un dron armado, un dron de otro perfil o cuatro paquetes perdidos seguidos |
| App | **Detener** o **Parar**, cerrar el panel o la app, ocultar la pestaña u otra ventana delante |
| App | Una respuesta de la placa que llega tarde o no corresponde al comando |
| Navegador | Ningún dron en 60 segundos. En `BENCH65`, 10 minutos o un dron armado |
| Navegador | En `DRIVE65`, un dron que arma sin que se lo pidan, o que informa armado 1,6 segundos después de bajar la llave |
| Android | Ningún dron en 45 segundos, o una pantalla que no responde durante 0,25 segundos |
| Android | Un dron que arma sin que se lo pidan, o sigue armado 1,6 segundos después de soltar |

### Comandos

115200 baudios, un comando por línea. Cada comando espera su respuesta. El primero llega dentro de los 0,28 segundos posteriores a `BENCH65 READY 2` o `DRIVE65 READY 1`. En `BENCH65` va centrado.

```text
app    BENCH65
placa  BENCH65 READY 2
app    B2 00001 1500 1500 1500 1000 0 0
placa  BA2 1 0 0 0 link 0
app    STOP
placa  BEND 960 12 0 60 51
```

```text
app    DRIVE65 1700
placa  DRIVE65 READY 1
app    B2 00001 1500 1500 1500 1000 0 0
placa  BA2 1 0 0 0 link 0
app    B2 00151 1500 1500 1500 1000 0 1
placa  BA2 151 1 1 0 ready 0
app    B2 00180 1620 1480 1500 1350 0 1
placa  BA2 180 1 1 1 armed 1160
app    B2 00181 1620 1480 1500 1350 0 0
placa  BA2 181 1 0 0 disarm 0
```

| Línea | Campos |
| --- | --- |
| `BENCH65` | Inicia una sesión. `ERR bench` sin perfil de enlace |
| `DRIVE65` | Inicia una sesión. El gas máximo, de `1100` a `2000`. `ERR bench` sin perfil de enlace o con otro número |
| `B2` | Número, alabeo, cabeceo, giro, gas, modo, armado. El modo es `0` para Angle, `1` para Horizon y, en `DRIVE65`, `2` para Air: AUX2 bajo, medio o alto. Otro valor termina la sesión. El número sube de a uno, de `00001` a `99999`. En `DRIVE65` sigue `00001` |
| `BX` | AUX3 a AUX8, cada uno `0`, `1` o `2` para bajo, medio o alto, como en `BX 0 2 0 0 0 1`. Solo en `DRIVE65`. No tiene respuesta y no mantiene viva la sesión. Empiezan bajos, y una línea mal escrita termina la sesión |
| `BA2` | Número, enlazado, pidiendo armar, canal de armado alto, motivo, milisegundos desde el pedido |
| `STOP` | Termina la sesión |
| `BEND` | Paquetes enviados, paquetes de sincronía, paquetes perdidos, ventanas de escucha, respuestas válidas |

| Motivo en `BA2` | Qué falta para armar |
| --- | --- |
| `ready` | Nada. Con el canal de armado alto, el informe de que el dron armó |
| `armed` | Nada. El dron informa que armó y los sticks están libres. Solo en `DRIVE65` |
| `link` | Respuestas recientes del dron vinculado y 60 % de calidad |
| `disarm` | Un informe de desarmado del dron. Con la llave arriba en `DRIVE65`, el dron se desarmó solo |
| `settle` | El reposo después del último intento. Solo en `BENCH65` |
| `center` | Sticks en reposo. En `BENCH65`, también Angle |
| `mode` | Un informe del dron, desarmado y listo. En `BENCH65`, en modo Angle |
| `power` | Dos lecturas válidas de batería |
| `slow` | Soltar el botón, después de una pausa de 0,19 segundos entre comandos. Solo en `BENCH65` |
| `limit` | Soltar el botón, después de 2 segundos. En `DRIVE65`, bajar la llave, porque el dron no informó que armó |

Un stick de `DRIVE65` llega a la controladora de vuelo como desde un transmisor ExpressLRS: 1000, 1500 y 2000 µs son 191, 992 y 1792 en CRSF.

### Llaves

| Canal | En la app | En una sesión |
| --- | --- | --- |
| AUX1 | Llave de armado | Bajo hasta que se cumplen todas las condiciones |
| AUX2 | Modo de vuelo | Bajo, medio o alto |
| AUX3 a AUX8 | Dos o tres posiciones cada una | Libres, también con el dron armado. Solo en `DRIVE65` |

La pestaña Modes de Betaflight decide qué hace cada canal: buzzer, modo tortuga, luces o blackbox, por ejemplo. Una llave llega en menos de 40 ms.

### Telemetría

La placa escucha en uno de cada 16 turnos de paquete y manda cada respuesta válida por USB. Un valor desaparece de la app cuando vence.

| Línea | Campos | Vence a los |
| --- | --- | ---: |
| `BL` | Respuestas, RSSI de las dos antenas, calidad en %, SNR, 1 si es el modelo vinculado | 1,66 s |
| `BR` | Respuestas | |
| `BF` | Modo de vuelo. Al final, `*` desarmado y listo, `!` bloqueado, `?` esperando GPS, nada armado. `!FS!` es failsafe | 1,6 s |
| `BS` | Cantidad y máscara de bits de los motivos para no armar | |
| `BT` | Temperatura del procesador de la controladora de vuelo en °C y su carga en %. Betaflight 4.5 o posterior. Cada 4 segundos en `DRIVE65`, cada 8 con el dron armado | 20 s |
| `BB` | Voltios × 10, amperios × 10, mAh, porcentaje | 2,4 s |
| `BV` | Celdas, voltios × 100, amperios × 100, mAh | 2,4 s |
| `BI` | Alabeo, cabeceo y giro en radianes × 10.000 | 1,2 s |
| `BD`, `BM` | Contadores de diagnóstico de la ESP32-C3 | |

### Pruebas

`./radio/test.sh --fast` ejecuta en una computadora las reglas de los dos firmwares, los comandos del navegador y sesiones completas con una placa y un dron simulados. Las sesiones de `DRIVE65` decodifican cada paquete y cubren el armado, el vuelo, cada rechazo y cada final, también con el 10 y el 20 % de los paquetes perdidos y con pausas de la app. 600 sesiones al azar y 83 minutos con el dron armado comprueban cuándo pueden estar altos el canal de armado y el gas. `./android/build.sh` ejecuta la sesión de la app contra una placa y un dron simulados.

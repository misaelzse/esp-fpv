# USB video protocol

Format of the video that the ESP32-C5 sends over USB, version `usbvideo30`.

[English](#english) · [Español](#español)

## English

The [receiver program](../video/firmware/README.md) sends the picture as packets of one row each, with lines of text between them. Single characters control it.

### Port

| Property | Value |
| --- | --- |
| USB device | `303a:1001`, the USB Serial/JTAG port of the chip |
| Access | Serial port (CDC-ACM), or the bulk endpoints of the CDC data interface |
| Baud rate | 115200. The USB link does not depend on it |
| DTR, RTS | Leave them unchanged. With the video off, their sequences restart the board |
| Transfers | Full USB packets of 64 bytes. A shorter or empty one ends a transfer, about every 4 ms while rows arrive |

### Session

1. Open the port and wait for a line that starts with `STATUS channel=` (every 2 seconds) or `HB t_s=` (every 5 seconds). Other ESP32 boards have the same USB numbers and do not send these lines.
2. Send `T`. The answer contains `USBVIDEO off` or `USBVIDEO on`.
3. If the video is off, send `V`. The board answers `USBVIDEO on 160x288/240 4bit mode=fast auto=1 test=0`, and rows follow while it receives a video signal.
4. To end, send `V` again and wait for `USBVIDEO off`.

`V`, `B` and `t` are toggles. Read the answer before sending one again.

### Packets

Numbers are little endian.

| Offset | Bytes | Field |
| ---: | ---: | --- |
| 0 | 2 | `C5 56` |
| 2 | 1 | Flags |
| 3 | 1 | Picture number, 0 to 255 and then 0 again |
| 4 | 2 | Row, 0 at the top |
| 6 | 2 | Width of the picture |
| 8 | 2 | Height of the picture |
| 10 | n | Data |
| 10 + n | 2 | CRC-16 of bytes 2 to 9 + n |

| Flag | Meaning when set | When clear |
| --- | --- | --- |
| Bit 0 | 4 bits per pixel | 8 bits per pixel |
| Bit 1 | PAL | NTSC |
| Bit 2 | Color | Brightness |
| Bit 3 | Row of the lower half of an interlaced picture | Row of the upper half, or the half is not known |

| Data | n | Content |
| --- | --- | --- |
| Brightness, 4 bits | width ÷ 2 | Two pixels per byte, the left one in the high half. 0 is black, 15 is white |
| Brightness, 8 bits | width | One pixel per byte. 0 is black, 255 is white |
| Color | 40 | A fortieth of the row per byte: 4, 6 or 8 pixels. Cb in the high half and Cr in the low half |

**Example.** `C5 56 01 2A 05 00 A0 00 F0 00` starts row 5 of picture 42, 160 × 240, NTSC, 4 bits. 80 bytes of pixels and the CRC follow.

**CRC.** CRC-16/CCITT-FALSE: polynomial `0x1021`, initial value `0xFFFF`, no reflection, no final XOR. The text `123456789` gives `0x29B1`.

**Color.** A color packet follows the brightness packet of the same row and repeats its header with bit 2 set (flags `05`). The program sends it for every fourth row of a field with 4 bits per pixel, when the NTSC signal has a color burst and the port has room: rows 0, 4, 8 and so on at 240 and 320 pixels, rows 0, 5, 8, 13, 16 and so on at 160 pixels. Each half byte v, from 0 to 15, is a color difference of (v − 8) ÷ 16, so 8 is no color. With Y from 0 to 1:

```text
R = Y + 1.402 Cr
G = Y − 0.344 Cb − 0.714 Cr
B = Y + 1.772 Cb
```

**Order.** The rows of a video field arrive from top to bottom. At 160 pixels each field brings every second row, at 240 and 320 pixels every third one, and the next fields bring the rest: place a row by its number. A row that finds no room in the port is left out and comes with a later field. A row can arrive again under the same picture number, and the newer one replaces it. The picture number changes when every row has been sent, or after the number of fields in the next table. Keep the previous pixels of a row until a new packet for it arrives.

**Halves.** An interlaced camera sends two fields per picture, and the lines of the second lie between those of the first. Bit 3 marks the rows of the lower half, for brightness and for color. Row number and height stay the same. For 480 lines, put row r of the upper half on line 2r and row r of the lower half on line 2r + 1. At 240 and 320 pixels every row changes its half each time it arrives, so 6 fields fill all 480 lines, 10 times per second. A decoder that shows 240 lines can ignore the bit. It stays clear for a camera without interlacing, for the test picture and for the first field after the video sync is found. Receivers from `usbvideo25` send it.

### Sizes

| Size | NTSC | PAL (preview) | Fields that share the rows | Pictures per second, NTSC | Fields per picture number, up to | Packet, 4 bits | Packet, 8 bits |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| `fast` | 160 × 240 | 160 × 288 | 2 | 30 | 5 | 92 bytes | 172 bytes |
| `normal` | 240 × 240 | 240 × 288 | 3 | 20 | 6 | 132 bytes | 252 bytes |
| `sharp` | 320 × 240 | 320 × 288 | 3 | 20 | 6 | 172 bytes | 332 bytes |

Every line of a field that has a turn becomes a row, and every size changes 60 times per second with NTSC. A color packet has 52 bytes. The program starts with the automatic size and 4 bits per pixel. The automatic size starts at `fast` and moves to `normal` after 3 seconds in which the port carries 85 % of the data of `normal`. It moves down after 2 seconds with less than 85 % of the rows, or at once below 65 %, and then waits 10 to 40 seconds before it moves up again. It never moves to `sharp`, because the data of `normal` does not show whether `sharp` fits.

The pixels hold no color carrier (3.58 MHz). At 160 pixels each one is the mean over 300 ns, and at the wider sizes over 275 ns: about one period of the carrier.

Receivers up to `usbvideo21` send 160 × 120 and 240 × 180 pixels (PAL 160 × 144 and 240 × 216), with color only at 160 pixels.

### Reading the stream

1. Search for `C5 56`. The bytes outside packets are text. A packet can stand in the middle of a text line, but never text inside a packet.
2. Read the 10 bytes of the header. Accept flags 0 to 3, 5, and the same with bit 3 (8 to 11 and 13), a width from 1 to 1024, a height from 1 to 625 and a row below the height.
3. Get n from the flags and the width, and wait for n + 12 bytes.
4. Calculate the CRC and compare it with the last two bytes, low byte first.
5. If it matches, use the packet and continue behind it. If not, continue the search one byte after its start, because an intact packet can begin inside a damaged one. Discard text up to the next line end.

Text lines are ASCII and end with `\n`. Ignore `\r`.

| Decoder in this repository | Reads |
| --- | --- |
| [`Stream` in web/stream.mjs](../web/stream.mjs) | Brightness, color and text |
| [`StreamReader` for Android](../android/app/src/main/java/org/espdroid/app/stream/StreamReader.java) | Brightness, color and text |

```js
import {Stream} from './web/stream.mjs';

const stream = new Stream(
  row => console.log(row.seq, row.y, row.pixels),      // brightness; pixels are valid during the call
  line => console.log(line),                           // text
  color => console.log(color.seq, color.y));           // Cb and Cr
stream.push(bytes);                                    // Uint8Array, in pieces of any size
```

### Whole signal lines

With `r`, `q` or `w` the board sends lines of the received signal instead of rows, for a decoder on the computer. These packets include the color burst. For each transmitted line, `r` and `q` carry 464 phase values derived from 2,320 samples. Only `w` carries all 2,720 I/Q samples of a selected line. The USB link cannot carry every line at 40 million samples per second. The viewer combines lines acquired at different times. The board starts in rows. In the [desktop viewer](../web/README.md#whole-signal-lines) use **Image → USB video** to request signal lines. Select rows to return.

| Key | A line carries | Bytes, typical | Lines per second |
| --- | --- | ---: | ---: |
| `r` | Phase, 16 steps per turn | 150 | 7,300 |
| `q` | Phase, 32 steps per turn | 190 | 5,200 to 5,700, simulated |
| `w` | Every I/Q sample | 2,738 | 340, simulated |

| Byte | Content |
| ---: | --- |
| 0 | `C5 57` |
| 2 | Flags: bit 0 phase (else samples), bit 1 PAL, bit 2 32 steps, bit 3 lower half |
| 3 | Field, counts up and wraps at 256 |
| 4 | Row, `uint16` |
| 6 | Bytes of the payload, `uint16` |
| 8 | First sample, counted from the line start, `int16` |
| 10 | Sync edge from the line start in 1/256 sample, `int16` |
| 12 | Sync level, turns per 50 ns × 65536, `int16` |
| 14 | Blanking level, the same unit, `int16` |
| 16 | Payload, then the CRC over bytes 2 to the end of the payload |

A sample lasts 25 ns. The phase has one value for 5 samples, 464 per line, as a prediction error in words of 1 to 8 bits. [`phase_code.h`](../video/firmware/src/phase_code.h) holds the tables and a decoder, [`rawline.h`](../video/firmware/src/rawline.h) the order of the lines. Numbers are little endian.

### Commands

Single ASCII characters, without Enter. Uppercase and lowercase differ.

| Send | Effect | Answer |
| --- | --- | --- |
| `V` | Video on or off | `USBVIDEO on …`, `USBVIDEO off frames=…` or, without enough memory, `USBVIDEO refused …` |
| `B` | 4 or 8 bits per pixel | `USBVIDEO on …`. With the video off, `USBVIDEO depth=…` |
| `P` | Next size: automatic, fast, normal, sharp | `USBVIDEO on …`. With the video off, `USBVIDEO size=…` |
| `p` | Automatic size | The same as `P` |
| `r`, `q`, `w` | [Whole signal lines](#whole-signal-lines) or rows | `USBVIDEO on lines=coded`, `fine` or `samples`. With the video off, `USBVIDEO lines=…` |
| `t` | Test picture on or off | `USBVIDEO on …`. With the video off, `USBVIDEO test=…` |
| `@R3` | Channel by name: band R, A, B, E, F or L and a number from 1 to 8 | `[CHANNEL] R3 5732 MHz` or `CHANNEL refused name=…` |
| `b`, `c` | Next band, next channel | `[CHANNEL] …` |
| `s` | Scan of the 48 channels, about 10 seconds. The video pauses meanwhile | `SCAN …` lines, then `[CHANNEL] …` |
| `T` | Status | Several lines, among them `C5VRX5 version=…`, `CONTROL channel=…` and `USBVIDEO …` |
| `R` | Radio report every second, on or off | `FIELD_DIAG stream=…`, then `FIELD_DIAG t=…` |
| `` ` `` | Restart into the loader | `C5VRX5 download_boot=requested`, then the port closes |

### Text lines

| Line | Sent | Content |
| --- | --- | --- |
| `USBVIDEO on 160x288/240 4bit mode=fast auto=1 test=0` | After each change of the format | Width, PAL height, NTSC height, bits per pixel, size, automatic size, test picture |
| `USBVIDEO on std=NTSC depth=4bit …` | After `T`, video on | Standard, bits per pixel and counters since the video was switched on |
| `USBVIDEO_RATE mode=fast … rows=7190 pictures=29.9 kBps=661 full=0 … exact=1 anchors=8` | After `T`, video on | Last full second: rows, refresh rate in Hz, kB/s and rows without room in the port. `exact=1`: the processor clock gives the position in the sample ring. `anchors`: how often it was set |
| `USBVIDEO off depth=4bit size=auto test=0` | After `T`, video off | Settings for the next start |
| `STATUS channel=R3 freq=5732 … video=1 … signal=64 …` | Every 2 seconds | Channel, MHz, video sync present, signal strength from 0 to 100 |
| `HB t_s=916 stage=ready gain=33 …` | Every 5 seconds | Seconds since the start, stage, receiver gain |
| `TEMP c=41` | After each `HB`, from `usbvideo25` | Temperature of the chip in °C. The line is missing while there is no valid reading |
| `SCAN candidate R3 5732 MHz video=88 offset_khz=350 quality=81 NTSC` | During a scan | Channel with a video signal, sync quality, frequency offset, signal strength, standard |
| `SCAN steady R3 5732 MHz video=88` | At the end of a scan | Second measurement of the best channels, up to six |
| `SCAN result=found channel=R3` | At the end of a scan | Selected channel. `none_kept` keeps the previous one |

---

## Español

El [programa receptor](../video/firmware/README.md#español) manda la imagen en paquetes de una fila cada uno, con líneas de texto entre ellos. Se controla con caracteres sueltos.

### Puerto

| Propiedad | Valor |
| --- | --- |
| Dispositivo USB | `303a:1001`, el puerto USB Serial/JTAG del chip |
| Acceso | Puerto serie (CDC-ACM) o los endpoints bulk de la interfaz de datos CDC |
| Velocidad | 115200. El enlace USB no depende de ella |
| DTR, RTS | Dejalos sin cambios. Con el video apagado, sus secuencias reinician la placa |
| Transferencias | Paquetes USB completos de 64 bytes. Uno más corto o vacío termina una transferencia, cada 4 ms aproximadamente mientras llegan filas |

### Sesión

1. Abrí el puerto y esperá una línea que empiece con `STATUS channel=` (cada 2 segundos) o `HB t_s=` (cada 5 segundos). Otras placas ESP32 tienen los mismos números USB y no mandan esas líneas.
2. Mandá `T`. La respuesta contiene `USBVIDEO off` o `USBVIDEO on`.
3. Si el video está apagado, mandá `V`. La placa contesta `USBVIDEO on 160x288/240 4bit mode=fast auto=1 test=0`, y las filas llegan mientras reciba una señal de video.
4. Para terminar, mandá `V` otra vez y esperá `USBVIDEO off`.

`V`, `B` y `t` alternan entre dos estados. Leé la respuesta antes de repetirlas.

### Paquetes

Los números van con el byte bajo primero.

| Posición | Bytes | Campo |
| ---: | ---: | --- |
| 0 | 2 | `C5 56` |
| 2 | 1 | Indicadores |
| 3 | 1 | Número de imagen, de 0 a 255 y otra vez 0 |
| 4 | 2 | Fila, 0 arriba |
| 6 | 2 | Ancho de la imagen |
| 8 | 2 | Alto de la imagen |
| 10 | n | Datos |
| 10 + n | 2 | CRC-16 de los bytes 2 a 9 + n |

| Indicador | En 1 | En 0 |
| --- | --- | --- |
| Bit 0 | 4 bits por píxel | 8 bits por píxel |
| Bit 1 | PAL | NTSC |
| Bit 2 | Color | Brillo |
| Bit 3 | Fila de la mitad inferior de una imagen entrelazada | Fila de la mitad superior, o la mitad no se conoce |

| Datos | n | Contenido |
| --- | --- | --- |
| Brillo, 4 bits | ancho ÷ 2 | Dos píxeles por byte, el izquierdo en la mitad alta. 0 es negro, 15 es blanco |
| Brillo, 8 bits | ancho | Un píxel por byte. 0 es negro, 255 es blanco |
| Color | 40 | Un cuarentavo de la fila por byte: 4, 6 u 8 píxeles. Cb en la mitad alta y Cr en la mitad baja |

**Ejemplo.** `C5 56 01 2A 05 00 A0 00 F0 00` empieza la fila 5 de la imagen 42, de 160 × 240, NTSC, 4 bits. Siguen 80 bytes de píxeles y el CRC.

**CRC.** CRC-16/CCITT-FALSE: polinomio `0x1021`, valor inicial `0xFFFF`, sin reflexión ni XOR final. El texto `123456789` da `0x29B1`.

**Color.** Un paquete de color sigue al paquete de brillo de la misma fila y repite su encabezado con el bit 2 en 1 (indicadores `05`). El programa lo manda para una de cada cuatro filas de un campo con 4 bits por píxel, cuando la señal NTSC trae la referencia de color y el puerto tiene lugar: filas 0, 4, 8 y así sucesivamente con 240 y 320 píxeles, filas 0, 5, 8, 13, 16 y así sucesivamente con 160 píxeles. Cada medio byte v, de 0 a 15, es una diferencia de color de (v − 8) ÷ 16, así que 8 es sin color. Con Y de 0 a 1:

```text
R = Y + 1.402 Cr
G = Y − 0.344 Cb − 0.714 Cr
B = Y + 1.772 Cb
```

**Orden.** Las filas de un campo de video llegan de arriba hacia abajo. Con 160 píxeles, cada campo trae una de cada dos filas, con 240 y 320 píxeles una de cada tres, y los campos siguientes traen el resto: ubicá cada fila por su número. Una fila que no encuentra lugar en el puerto se omite y llega con un campo posterior. Una fila puede llegar otra vez con el mismo número de imagen, y la más nueva la reemplaza. El número de imagen cambia cuando se mandaron todas las filas, o después de la cantidad de campos de la tabla siguiente. Conservá los píxeles anteriores de una fila hasta que llegue un paquete nuevo para ella.

**Mitades.** Una cámara entrelazada manda dos campos por imagen, y las líneas del segundo quedan entre las del primero. El bit 3 marca las filas de la mitad inferior, en brillo y en color. El número de fila y el alto no cambian. Para 480 líneas, poné la fila r de la mitad superior en la línea 2r y la fila r de la mitad inferior en la línea 2r + 1. Con 240 y 320 píxeles, cada fila cambia de mitad cada vez que llega, así que 6 campos completan las 480 líneas, 10 veces por segundo. Un decodificador que muestra 240 líneas puede ignorar el bit. Queda en 0 con una cámara sin entrelazado, con la imagen de prueba y en el primer campo después de encontrar el sincronismo. Lo mandan los receptores desde `usbvideo25`.

### Tamaños

| Tamaño | NTSC | PAL (vista previa) | Campos que comparten las filas | Imágenes por segundo, NTSC | Campos por número de imagen, hasta | Paquete, 4 bits | Paquete, 8 bits |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| `fast` | 160 × 240 | 160 × 288 | 2 | 30 | 5 | 92 bytes | 172 bytes |
| `normal` | 240 × 240 | 240 × 288 | 3 | 20 | 6 | 132 bytes | 252 bytes |
| `sharp` | 320 × 240 | 320 × 288 | 3 | 20 | 6 | 172 bytes | 332 bytes |

Cada línea de un campo a la que le toca se convierte en una fila, y todos los tamaños cambian 60 veces por segundo con NTSC. Un paquete de color tiene 52 bytes. El programa arranca con el tamaño automático y 4 bits por píxel. El tamaño automático empieza en `fast` y pasa a `normal` después de 3 segundos en los que el puerto lleva el 85 % de los datos de `normal`. Baja después de 2 segundos con menos del 85 % de las filas, o enseguida por debajo del 65 %, y espera de 10 a 40 segundos antes de volver a subir. Nunca pasa a `sharp`, porque los datos de `normal` no muestran si `sharp` entra.

Los píxeles no contienen la portadora de color (3,58 MHz). Con 160 píxeles, cada uno es el promedio de 300 ns, y en los tamaños más anchos, de 275 ns: cerca de un período de la portadora.

Los receptores hasta `usbvideo21` mandan 160 × 120 y 240 × 180 píxeles (PAL 160 × 144 y 240 × 216), con color solo en 160 píxeles.

### Leer los datos

1. Buscá `C5 56`. Los bytes que están fuera de los paquetes son texto. Un paquete puede quedar en medio de una línea de texto, pero nunca hay texto dentro de un paquete.
2. Leé los 10 bytes del encabezado. Aceptá los indicadores 0 a 3, 5 y los mismos con el bit 3 (8 a 11 y 13), un ancho de 1 a 1024, un alto de 1 a 625 y una fila menor que el alto.
3. Calculá n a partir de los indicadores y del ancho, y esperá n + 12 bytes.
4. Calculá el CRC y comparalo con los dos últimos bytes, el bajo primero.
5. Si coincide, usá el paquete y seguí después de él. Si no, seguí la búsqueda un byte después de su comienzo, porque un paquete sano puede empezar dentro de uno dañado. Descartá el texto hasta el próximo fin de línea.

Las líneas de texto son ASCII y terminan con `\n`. Ignorá `\r`.

| Decodificador de este repositorio | Lee |
| --- | --- |
| [`Stream` en web/stream.mjs](../web/stream.mjs) | Brillo, color y texto |
| [`StreamReader` para Android](../android/app/src/main/java/org/espdroid/app/stream/StreamReader.java) | Brillo, color y texto |

```js
import {Stream} from './web/stream.mjs';

const stream = new Stream(
  row => console.log(row.seq, row.y, row.pixels),      // brillo; los píxeles valen durante la llamada
  line => console.log(line),                           // texto
  color => console.log(color.seq, color.y));           // Cb y Cr
stream.push(bytes);                                    // Uint8Array, en partes de cualquier tamaño
```

### Líneas completas de la señal

Con `r`, `q` o `w` la placa manda líneas de la señal recibida en vez de filas, para un decodificador en la computadora. Los paquetes incluyen la ráfaga de referencia del color. Por cada línea transmitida, `r` y `q` entregan 464 valores de fase calculados a partir de 2.320 muestras. Solo `w` entrega las 2.720 muestras I/Q de una línea seleccionada. La conexión USB no alcanza para enviar todas las líneas a 40 millones de muestras por segundo. El visor reúne líneas recibidas en distintos momentos. La placa arranca en filas. En el [visor de escritorio](../web/README.md#líneas-completas-de-la-señal) elegí **Imagen → Video por USB** para pedir líneas de señal. Para volver elegí filas.

| Tecla | Una línea lleva | Bytes, típico | Líneas por segundo |
| --- | --- | ---: | ---: |
| `r` | Fase, 16 pasos por vuelta | 150 | 7300 |
| `q` | Fase, 32 pasos por vuelta | 190 | 5200 a 5700, simulado |
| `w` | Todas las muestras I/Q | 2738 | 340, simulado |

| Byte | Contenido |
| ---: | --- |
| 0 | `C5 57` |
| 2 | Indicadores: bit 0 fase (si no, muestras), bit 1 PAL, bit 2 32 pasos, bit 3 mitad inferior |
| 3 | Campo, sube de a uno y vuelve a 0 en 256 |
| 4 | Fila, `uint16` |
| 6 | Bytes del contenido, `uint16` |
| 8 | Primera muestra, contada desde el comienzo de la línea, `int16` |
| 10 | Flanco de sincronismo desde el comienzo de la línea en 1/256 de muestra, `int16` |
| 12 | Nivel de sincronismo, vueltas por 50 ns × 65536, `int16` |
| 14 | Nivel de borrado, en la misma unidad, `int16` |
| 16 | Contenido y después el CRC, desde el byte 2 hasta el final del contenido |

Una muestra dura 25 ns. La fase tiene un valor cada 5 muestras, 464 por línea, como error de predicción en palabras de 1 a 8 bits. [`phase_code.h`](../video/firmware/src/phase_code.h) tiene las tablas y un decodificador, y [`rawline.h`](../video/firmware/src/rawline.h) el orden de las líneas. Los números son little endian.

### Comandos

Son caracteres ASCII sueltos, sin Enter. Las mayúsculas y las minúsculas son distintas.

| Mandar | Efecto | Respuesta |
| --- | --- | --- |
| `V` | Prende o apaga el video | `USBVIDEO on …`, `USBVIDEO off frames=…` o, sin memoria suficiente, `USBVIDEO refused …` |
| `B` | 4 u 8 bits por píxel | `USBVIDEO on …`. Con el video apagado, `USBVIDEO depth=…` |
| `P` | Tamaño siguiente: automático, rápido, normal, nítido | `USBVIDEO on …`. Con el video apagado, `USBVIDEO size=…` |
| `p` | Tamaño automático | La misma que `P` |
| `r`, `q`, `w` | [Líneas completas de la señal](#líneas-completas-de-la-señal) o filas | `USBVIDEO on lines=coded`, `fine` o `samples`. Con el video apagado, `USBVIDEO lines=…` |
| `t` | Prende o apaga la imagen de prueba | `USBVIDEO on …`. Con el video apagado, `USBVIDEO test=…` |
| `@R3` | Canal por su nombre: banda R, A, B, E, F o L y número del 1 al 8 | `[CHANNEL] R3 5732 MHz` o `CHANNEL refused name=…` |
| `b`, `c` | Banda siguiente, canal siguiente | `[CHANNEL] …` |
| `s` | Búsqueda en los 48 canales, unos 10 segundos. El video se pausa mientras tanto | Líneas `SCAN …` y después `[CHANNEL] …` |
| `T` | Estado | Varias líneas, entre ellas `C5VRX5 version=…`, `CONTROL channel=…` y `USBVIDEO …` |
| `R` | Prende o apaga un informe de la radio por segundo | `FIELD_DIAG stream=…` y después `FIELD_DIAG t=…` |
| `` ` `` | Reinicio en modo de carga | `C5VRX5 download_boot=requested` y después el puerto se cierra |

### Líneas de texto

| Línea | Cuándo llega | Contenido |
| --- | --- | --- |
| `USBVIDEO on 160x288/240 4bit mode=fast auto=1 test=0` | Después de cada cambio de formato | Ancho, alto PAL, alto NTSC, bits por píxel, tamaño, tamaño automático, imagen de prueba |
| `USBVIDEO on std=NTSC depth=4bit …` | Después de `T`, con video | Norma, bits por píxel y contadores desde que se prendió el video |
| `USBVIDEO_RATE mode=fast … rows=7190 pictures=29.9 kBps=661 full=0 … exact=1 anchors=8` | Después de `T`, con video | Último segundo completo: filas, frecuencia de refresco en Hz, kB/s y filas sin lugar en el puerto. `exact=1`: el reloj del procesador da la posición en el anillo de muestras. `anchors`: cuántas veces se fijó |
| `USBVIDEO off depth=4bit size=auto test=0` | Después de `T`, sin video | Ajustes para el próximo arranque del video |
| `STATUS channel=R3 freq=5732 … video=1 … signal=64 …` | Cada 2 segundos | Canal, MHz, sincronismo de video presente, intensidad de la señal de 0 a 100 |
| `HB t_s=916 stage=ready gain=33 …` | Cada 5 segundos | Segundos desde el arranque, etapa, ganancia del receptor |
| `TEMP c=41` | Después de cada `HB`, desde `usbvideo25` | Temperatura del chip en °C. La línea falta mientras no hay una lectura válida |
| `SCAN candidate R3 5732 MHz video=88 offset_khz=350 quality=81 NTSC` | Durante una búsqueda | Canal con señal de video, calidad del sincronismo, desvío de frecuencia, intensidad, norma |
| `SCAN steady R3 5732 MHz video=88` | Al final de una búsqueda | Segunda medición de los mejores canales, hasta seis |
| `SCAN result=found channel=R3` | Al final de una búsqueda | Canal elegido. `none_kept` conserva el anterior |

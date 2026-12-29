# Shared pictures

Format with which a source passes the video of the ESP32-C5 on to other screens in the local network, version 1.

**Experimental** · [English](#english) · [Español](#español)

## English

- **Source:** reads the board and shares its picture. In this repository: [`tools/share`](../tools/share/README.md), for a computer.
- **Reader:** shows the picture. The [iPhone app](../ios/README.md), or the page that the source serves to Safari and other browsers.

The source passes on the packets of the board as they are, in WebSocket frames, without compressing anything. The [Android app](phone-apps.md) shares single JPEG pictures with its own page and does not use this format.

### Finding the source

Sharing is off until a person starts it. It ends when they stop it, unplug the board or close the program.

| | Address |
| --- | --- |
| Page, and content of the QR code | `http://192.168.1.23:8080/k7m3xq/` |
| Stream | `ws://192.168.1.23:8080/k7m3xq/stream` |

- **QR code.** It holds the address of the page. A reader app adds `stream`. It accepts only `http`, a private IPv4 address and one path of six letters of the key.
- **Name.** The source announces the Bonjour service `_esp-fpv._tcp` with its port and the text `version=1`. The name is `esp-fpv` and two random digits. It holds no name of a device or a person. The reader asks for the key.
- **Key.** Six characters out of `abcdefghjkmnpqrstuvwxyz23456789`, new at every start, from a secure random generator. It is not announced, logged or stored.

| Request | Answer |
| --- | --- |
| Wrong key | `404` after 500 ms |
| `Origin` other than `http://` and its own `Host` | `403` |
| A fifth reader | `503` |

**The connection is not encrypted.** Anyone who records the traffic of the same Wi-Fi can read the key and the picture. The analog video of the drone is open to every receiver nearby.

### Messages

WebSocket, [RFC 6455](https://www.rfc-editor.org/rfc/rfc6455), version 13, without extensions or subprotocols. The source sends whole frames and answers a ping. A reader sends whole frames of at most 125 bytes and gives no commands.

**Rows, from the source, binary.** One or more whole packets of the board, at most 8,192 bytes. [USB video](usb-video.md#english) describes the packets. A color packet follows the brightness packet of the same row and picture number in the same message, otherwise it does not count. The binary messages of a connection in a row are a recording that the viewers can open. Text of the board is left out.

**Status, from the source, text.** First message of a connection, then once a second and at once when `state` or `channel` changes.

```json
{"type": "status", "version": 1, "state": "picture", "channel": "R1", "mhz": 5658, "signal": 72, "pictures": 34.7}
```

| Field | Content |
| --- | --- |
| `state` | `picture`, `no_picture` (the board works, no video arrives), `searching` (the board scans the channels), `no_board` |
| `channel`, `mhz` | Name and frequency, or `null` |
| `signal` | 0 to 100, or `null` without a value from the board for 3 s. 100 × (80 − gain) ÷ 60, limited to 0 and 100 |
| `pictures` | Rows of the board per second divided by the height, mean of the last 2 s |

A reader ignores fields and types that it does not know.

**Report, from the reader, text.** All bytes of binary messages since the connection began, sent after each drawing with new rows and after each status.

```json
{"type": "seen", "bytes": 12600}
```

| Close code | Meaning | Reader |
| --- | --- | --- |
| 1000 | The reader left | |
| 1001 | Sharing has ended | Says so and does not try again |
| 1002 | The reader sent something wrong | Tries again |
| 1008 | No report for 5 s | Tries again when it is visible |
| none | Connection lost | Tries again after 0.5 s, 1 s, then every 2 s. A `404` means that sharing has ended |

### Source

Old rows never wait. The source keeps the newest packet of each row with its color, not a queue.

1. A packet with a good checksum replaces the one of the same row. A new size empties the store.
2. Every 8 ms, for each reader, it sends the rows that this reader does not have yet, starting behind the last one sent, in messages of up to 8,192 bytes.
3. It sends only while fewer than 32,768 bytes are unreported: bytes sent minus the last `seen`.
4. `TCP_NODELAY` is on.

A new reader gets the whole picture at once. A slow link costs pictures, not delay.

### Reader

1. It checks mark, flags, size and checksum of each packet. If one is wrong it goes on one byte later. It drops what is left at the end of a message.
2. It draws at most once per refresh of the screen, with all rows that have arrived.
3. It starts with black when the size changes.
4. Rows without color take the color between the nearest colored rows, at most 4 rows away and 12 pictures old.
5. **It never shows an old picture as live.** After 1 s without a row it covers the picture and shows the state.
6. It closes the connection when it is hidden and opens it again when it is visible.

| State | Shown |
| --- | --- |
| `picture`, but no row for 1 s | Waiting for the picture… |
| `no_picture` | No signal |
| `searching` | Searching for the drone… |
| `no_board` | The receiver is not connected |
| Connection lost | Connection lost. Trying again… |
| Sharing has ended | Sharing has ended. Scan the new code. |

The warning **Slow video · Do not fly** stays on the screen.

### Example sessions

[`ios/Fixtures`](../ios/Fixtures) holds sessions made from the test picture of the board. Color, faults and the other sizes are generated.

| File | Content |
| --- | --- |
| `fast-color.json` | 160 × 120 with color, new rows, the number from 255 to 0, other states |
| `sizes.json` | NTSC and PAL sizes, 4 and 8 bits, color, both halves |
| `faults.json` | Wrong checksum, unknown flags, a row outside the picture, the mark inside a row, a color packet at the wrong place, a cut packet, an unknown message |
| `board-fast.stream`, `board-detail.stream` | The bytes of the board behind them |

Play the `steps` in order:

| Step | Meaning |
| --- | --- |
| `text`, `binary` | A message of the source, binary ones in Base64 |
| `report` | The report that a reader sends if it draws now |
| `expect` with `state` | The status that the reader has now |
| `expect` with `greySha256` | Width, height and SHA-256 of the gray levels, one byte per pixel, 0 for missing rows, and `points` as x, y, R, G, B with a tolerance of 1 |

`python3 ios/Fixtures/test_sessions.py` checks them. `make_sessions.py` writes them again.

## Español

- **Fuente:** lee la placa y comparte su imagen. En este repositorio: [`tools/share`](../tools/share/README.md#español), para una computadora.
- **Lector:** muestra la imagen. La [app para iPhone](../ios/README.md#español), o la página que la fuente entrega a Safari y a otros navegadores.

La fuente pasa los paquetes de la placa tal como llegan, en tramas WebSocket, sin comprimir nada. La [app de Android](phone-apps.md#español) comparte imágenes JPEG con su propia página y no usa este formato.

### Encontrar la fuente

No se comparte nada hasta que una persona lo inicia. Termina cuando lo detiene, desconecta la placa o cierra el programa.

| | Dirección |
| --- | --- |
| Página, y contenido del código QR | `http://192.168.1.23:8080/k7m3xq/` |
| Video | `ws://192.168.1.23:8080/k7m3xq/stream` |

- **Código QR.** Lleva la dirección de la página. Una app lectora agrega `stream`. Acepta solo `http`, una dirección IPv4 privada y una ruta de seis letras de la clave.
- **Nombre.** La fuente anuncia el servicio Bonjour `_esp-fpv._tcp` con su puerto y el texto `version=1`. El nombre es `esp-fpv` y dos dígitos al azar. No lleva el nombre de un equipo ni de una persona. El lector pide la clave.
- **Clave.** Seis caracteres de `abcdefghjkmnpqrstuvwxyz23456789`, nuevos en cada inicio, de un generador aleatorio seguro. No se anuncia, no se registra y no se guarda.

| Pedido | Respuesta |
| --- | --- |
| Clave incorrecta | `404` a los 500 ms |
| `Origin` distinto de `http://` y su propio `Host` | `403` |
| Un quinto lector | `503` |

**La conexión no está cifrada.** Quien grabe el tráfico del mismo Wi-Fi puede leer la clave y la imagen. El video analógico del dron está abierto a cualquier receptor cercano.

### Mensajes

WebSocket, [RFC 6455](https://www.rfc-editor.org/rfc/rfc6455), versión 13, sin extensiones ni subprotocolos. La fuente manda tramas enteras y responde un ping. El lector manda tramas enteras de hasta 125 bytes y no da órdenes.

**Filas, de la fuente, binario.** Uno o más paquetes enteros de la placa, hasta 8192 bytes. [Video por USB](usb-video.md#español) describe los paquetes. Un paquete de color sigue al de brillo de la misma fila y el mismo número de imagen en el mismo mensaje; si no, no cuenta. Los mensajes binarios de una conexión, uno tras otro, forman una grabación que los visores pueden abrir. El texto de la placa queda afuera.

**Estado, de la fuente, texto.** Primer mensaje de una conexión, después uno por segundo y enseguida cuando cambian `state` o `channel`.

```json
{"type": "status", "version": 1, "state": "picture", "channel": "R1", "mhz": 5658, "signal": 72, "pictures": 34.7}
```

| Campo | Contenido |
| --- | --- |
| `state` | `picture`, `no_picture` (la placa funciona, no llega video), `searching` (la placa recorre los canales), `no_board` |
| `channel`, `mhz` | Nombre y frecuencia, o `null` |
| `signal` | De 0 a 100, o `null` si la placa no lo informa en 3 s. 100 × (80 − ganancia) ÷ 60, entre 0 y 100 |
| `pictures` | Filas de la placa por segundo divididas por la altura, promedio de los últimos 2 s |

El lector ignora los campos y tipos que no conoce.

**Informe, del lector, texto.** Todos los bytes de mensajes binarios desde el comienzo de la conexión, después de cada dibujo con filas nuevas y después de cada estado.

```json
{"type": "seen", "bytes": 12600}
```

| Código de cierre | Significado | Lector |
| --- | --- | --- |
| 1000 | El lector se fue | |
| 1001 | Se dejó de compartir | Lo dice y no vuelve a probar |
| 1002 | El lector mandó algo incorrecto | Vuelve a probar |
| 1008 | Sin informe durante 5 s | Vuelve a probar cuando está visible |
| ninguno | Se cortó la conexión | Vuelve a probar a los 0,5 s, a 1 s y después cada 2 s. Un `404` significa que se dejó de compartir |

### Fuente

Las filas viejas nunca esperan. La fuente guarda el paquete más nuevo de cada fila con su color, no una cola.

1. Un paquete con suma de control correcta reemplaza al de la misma fila. Un tamaño nuevo vacía el depósito.
2. Cada 8 ms manda a cada lector las filas que todavía no tiene, desde la siguiente a la última enviada, en mensajes de hasta 8192 bytes.
3. Manda solo mientras hay menos de 32.768 bytes sin informar: bytes enviados menos el último `seen`.
4. `TCP_NODELAY` está activo.

Un lector nuevo recibe la imagen entera de una vez. Un enlace lento cuesta imágenes, no demora.

### Lector

1. Controla marca, indicadores, tamaño y suma de control de cada paquete. Si uno falla, sigue un byte más adelante. Descarta lo que sobra al final de un mensaje.
2. Dibuja como máximo una vez por refresco de pantalla, con todas las filas que llegaron.
3. Empieza en negro cuando cambia el tamaño.
4. Las filas sin color toman el color intermedio de las filas con color más cercanas, a 4 filas y 12 imágenes como máximo.
5. **Nunca muestra una imagen vieja como si fuera en vivo.** Tras 1 s sin filas tapa la imagen y muestra el estado.
6. Cierra la conexión cuando queda oculto y la abre de nuevo cuando está visible.

| Estado | Se muestra |
| --- | --- |
| `picture`, pero sin filas durante 1 s | Esperando la imagen… |
| `no_picture` | Sin señal |
| `searching` | Buscando el dron… |
| `no_board` | El receptor no está conectado |
| Conexión perdida | Se cortó la conexión. Probando de nuevo… |
| Se dejó de compartir | Ya no se comparte. Escaneá el código nuevo. |

El aviso **Imagen lenta · No volar** queda siempre en pantalla.

### Sesiones de ejemplo

[`ios/Fixtures`](../ios/Fixtures) tiene sesiones hechas con la imagen de prueba de la placa. El color, las fallas y los otros tamaños son generados. Las tablas de [Example sessions](#example-sessions) describen los archivos y los pasos.

`python3 ios/Fixtures/test_sessions.py` las comprueba. `make_sessions.py` las escribe de nuevo.

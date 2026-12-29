# Shared pictures

One contract for every device that shows the video of the C5 over the network. An iPhone needs it, because it cannot read the board by cable.

- **Source:** reads the board and shares its picture. The Android app, a computer, and later an ESP32-S3 beside the C5.
- **Reader:** shows the picture. The iPhone app, or the page that every source serves to Safari and other browsers.

Basis of each number: **M** measured by us, **K** stated by the maker or author, **C** calculated, **E** guessed. The delay from antenna to screen has not been measured.

## Decision

**The source passes on the packets of the board as they are, in WebSocket frames.** It compresses nothing. Safari and Swift both read WebSocket without a library.

| | Packets as they are | JPEG as the app shares now | Small JPEG, sent for every picture |
| --- | --- | --- | --- |
| Size | 160x120, color | 640x480 | 160x120 |
| Bytes a picture | 12,600 (C) | 9,500 to 27,300 (M, note 1) | 2,100 to 4,200 (M, note 1) |
| Pictures a second | 34.7 (M, with a drone) | at most 10 (C) | 34.7 (assumed) |
| Data rate | **437 kB/s, 3.5 Mbit/s** (C) | 95 to 273 kB/s (C) | 73 to 146 kB/s (C) |
| Delay from source to screen, mean | **19 ms** (C, note 2) | 93 ms (C, note 2) | 31 ms (C, note 2) |
| The same, longest | 34 ms (C) | 165 ms (C) | 55 ms (C) |
| Work of the source for a picture | 0.03 ms (M, note 3) | 0.8 to 1.3 ms (M, note 3) | 0.1 ms, plus coloring (M, note 3) |
| Works on an S3 | copies bytes | has to color and compress each picture | the same |

1. The test picture of the board with made-up color, quality 70: without and with made-up noise of 12 of 255 levels. Compressed by Chromium on a computer. The author of ESP-VRX states 28 KB for 320x240 (K).
2. Assumes 20 Mbit/s and 4 ms through the air (E), a 60 Hz screen, and 2 to 5 ms to compress and 1 to 3 ms to open a JPEG on a phone (E). The present app also takes at most one picture each 100 ms and looks every 25 ms (C). It is only the way from the source to the reader: camera, radio, board, cable and the screen itself come on top.
3. On a computer, not on a phone: the packets in Node, JPEG in Chromium.

Other sizes: 240x180 needs 672 kB/s or 5.4 Mbit/s at 28.3 pictures/s (C from M). The USB port carried at most 730 kB/s or 5.8 Mbit/s (M), so no source has to send more to one reader. If source and reader both use the Wi-Fi of the same router, each byte goes through the air twice. A hotspot on the source avoids that.

**Not chosen:**

- **H.264:** the page would need [`VideoDecoder`](https://developer.mozilla.org/en-US/docs/Web/API/VideoDecoder), which browsers offer only on HTTPS pages.
- **UDP:** Safari gives a page no access to it.
- **WebRTC and WebTransport:** they need encryption with certificates, too much for an S3 and for a local address.

## Finding the source

Sharing is **off until a person starts it**. It ends when they stop it, unplug the board or leave the app.

| | Address |
| --- | --- |
| Page, and content of the QR code | `http://192.168.1.23:8080/k7m3xq/` |
| Stream | `ws://192.168.1.23:8080/k7m3xq/stream` |

**By QR code.** The camera of a phone opens the page. The iPhone app reads the same code and adds `stream`. It accepts only `http`, a private IPv4 address and one path of six letters of the key.

**By name.** While sharing is on, the source announces the Bonjour service `_esp-fpv._tcp` with its port and the text `version=1`. The name is `esp-fpv` and two random digits, such as `esp-fpv 47`, which the source also shows beside the code. It never contains the name of the device or of a person. The reader lists the names and asks for the key.

**The key** has six characters out of `abcdefghjkmnpqrstuvwxyz23456789`. Each start makes a new one with a secure random generator.

- It is never announced, logged or kept.
- A wrong key gets `404` after 500 ms. With at most 12 connections open, guessing takes 214 days for half of all keys (C).
- A request with an `Origin` other than `http://` and its own `Host` gets `403`, so no other page can use the browser of a person.
- A source takes up to 4 readers. The next one gets `503`.

**Not encrypted.** Someone who can record the traffic of the same Wi-Fi can read the key and the picture. The analog video of the drone is open to every receiver nearby in any case.

## Messages

WebSocket, [RFC 6455](https://www.rfc-editor.org/rfc/rfc6455), version 13, without extensions or subprotocols. The source sends whole frames only and answers a ping. A reader sends whole frames of at most 125 bytes.

### Rows, from the source, binary

One or more whole packets of the board, **at most 8,192 bytes**. All binary messages of a connection in a row are a recording that the present viewers can read. Text of the board is left out.

| Offset | Size | Field, little endian |
| --- | --- | --- |
| 0 | 2 | `C5 56` |
| 2 | 1 | Flags. Bit 0: 4 bits a pixel. Bit 1: PAL. Bit 2: color. Bit 3: lower half of an interlaced picture. Any other bit: not a packet |
| 3 | 1 | Picture number, 255 is followed by 0 |
| 4 | 2 | Row |
| 6 | 2 | Width of the picture, up to 1,024 |
| 8 | 2 | Height, up to 625 |
| 10 | width, width / 2 or 40 | Content |
| end | 2 | CRC-16/CCITT-FALSE from offset 2 to the end of the content |

- **Grey, 4 bits:** the left pixel is in the high half. Level = value x 17. **8 bits:** one byte a pixel.
- **Color,** flags 5 (NTSC) or 7 (PAL), any width that 40 divides: 40 bytes, each for a fortieth of the row, Cb in the high half, Cr in the low one. Difference = (value - 8) / 16 of the full level.
  R = Y + 1.402 Cr, G = Y - 0.344136 Cb - 0.714136 Cr, B = Y + 1.772 Cb.
- **A color packet directly follows the grey packet of the same row and picture number,** in the same message. Otherwise it does not count.
- Rows come in any order and from different pictures. A new row replaces the old one at its place, also when it brings the other half.

### Status, from the source, text

First message of a connection, then once a second and at once when `state` or `channel` changes.

```json
{"type": "status", "version": 1, "state": "picture", "channel": "R1", "mhz": 5658, "signal": 72, "pictures": 34.7}
```

| Field | Content |
| --- | --- |
| `state` | `picture`, `no_picture` (the board works, no video arrives), `searching` (the board scans the channels), `no_board` |
| `channel`, `mhz` | Name and frequency, or `null` |
| `signal` | 0 to 100, or `null` if the board has not told it for 3 s. 100 x (80 - gain) / 60, limited to 0 and 100, as the Android app does |
| `pictures` | Rows that the board sent in a second, divided by the height. Mean of the last 2 s |

Size, standard and color are in the rows. A reader ignores fields and types that it does not know.

### Report, from the reader, text

```json
{"type": "seen", "bytes": 12600}
```

All bytes of binary messages received since the connection began. The reader sends it **after each drawing that showed new rows**, and after each status. It tells the source how much is still on its way, and that somebody is watching.

There are no commands in version 1: a reader only watches.

### End

| Close code | Meaning | Reader |
| --- | --- | --- |
| 1000 | The reader left | |
| 1001 | Sharing has ended | Says so, does not try again |
| 1002 | The reader sent something wrong | Tries again |
| 1008 | No report for 5 s | Tries again when it is visible |
| none | Connection lost | Tries again after 0.5 s, 1 s, then every 2 s. If the page address answers `404`, the key is over: says that sharing has ended |

## What a source does

Old rows must never wait, so the source keeps no queue. It keeps a **shelf: the newest packet of each row,** with its color.

1. A packet with a good checksum goes on the shelf and replaces the one of the same row. A new size empties the shelf.
2. Every 8 ms, for each reader: take the rows that this reader does not have yet, starting behind the last one sent, up to 8,192 bytes, and send them as one message. Repeat while rows are left.
3. **Send only while fewer than 32,768 bytes are unreported** (bytes sent minus the last `seen`). Otherwise the rows stay on the shelf, where newer ones replace them.
4. Switch off Nagle's algorithm (`TCP_NODELAY`).

A new reader gets the whole picture at once this way. TCP repeats what the Wi-Fi loses. A slow link costs pictures, not delay. Calculated with a made-up link, 46.5 pictures/s with color, 4 ms one way:

| Link | Age of a row on arrival, mean / 95 % / longest | Pictures/s | The same with a queue, mean over 20 s of video |
| --- | --- | --- | --- |
| 20 Mbit/s | 11 / 15 / 17 ms | 46.5 | 11 ms |
| 20 Mbit/s, stands still for 100 ms every 2 s | 13 / 15 / 112 ms | 45.5 | 14 ms |
| 5 Mbit/s, stands still for 100 ms every 2 s | 31 / 59 / 130 ms | 45.0 | 380 ms |
| 3 Mbit/s | 89 / 106 / 133 ms | 29.2 | 6.5 s and growing |

The limit costs pictures if an answer takes longer than about 50 ms on a fast network: 44.9 instead of 46.5 (C). It is a number of the source alone and can change without a new version.

## What a reader does

1. Checks each packet: mark, flags, size, checksum. If one is wrong it goes on one byte later. It forgets what is left at the end of a message.
2. Draws at most once for each refresh of the screen, with all rows that have arrived.
3. Starts with black when the size changes. Rows that never came stay black.
4. Gives rows without color of their own the color between the nearest colored rows, at most 4 rows away. Color older than 12 pictures does not count.
5. **Never shows an old picture as if it were live.** After 1 s without a row it covers the picture and shows the state.
6. Closes the connection when it is hidden and opens it again when it is visible.

| Shown | English | Spanish |
| --- | --- | --- |
| `picture`, but no row for 1 s | Waiting for the picture… | Esperando la imagen… |
| `no_picture` | No signal | Sin señal |
| `searching` | Searching for the drone… | Buscando el dron… |
| `no_board` | The receiver is not connected | El receptor no está conectado |
| Connection lost | Connection lost. Trying again… | Se cortó la conexión. Probando de nuevo… |
| Sharing has ended | Sharing has ended. Scan the new code. | Ya no se comparte. Escaneá el código nuevo. |

The warning **Slow video · Do not fly** stays on the screen, as in the Android app.

### iPhone app

- **`URLSessionWebSocketTask`.** Both it and the Network framework read the stream in our trial on a computer (M, macOS). Only `URLSession` told the `404` of a wrong key and the close code 1001.
- `Info.plist`: [`NSAllowsLocalNetworking`](https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsallowslocalnetworking) (since iOS 17 an address of numbers is refused without it), `NSLocalNetworkUsageDescription`, `NSBonjourServices` with `_esp-fpv._tcp`, `NSCameraUsageDescription` for the code.
- The [multicast entitlement](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy) is not needed for looking up one named service. Safari needs no permission for the local network.
- The app can keep the screen on. A page cannot: browsers allow the [wake lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API) only on HTTPS pages.

### Page

- It has to come from the source itself. A page from an HTTPS address may not open `ws://`.
- `connect-src` in its content policy names `ws://` with address and port. `'self'` worked in the present WebKit (M), but older versions [refuse it](https://bugs.webkit.org/show_bug.cgi?id=201591).
- There is one page for all sources: `android/app/src/main/assets/share`. A computer and an S3 serve the same files and fill in the same texts.

## Change in the Android app

Address, key, QR code, permission, limits and panel stay as they are.

| Part | Change |
| --- | --- |
| `stream/StreamReader` | `Output` gets `default void packet(byte[] data, int at, int size) {}`, called for each packet with a good checksum, grey or color |
| `stream/RowShelf`, new | The shelf above. `ReceiverSession` fills it from `packet`, beside `Picture`. It copies nothing while nobody shares |
| `share/WebSocket`, new | Accepts a connection, writes frames, reads the short masked frames of the reader. Key `dGhlIHNhbXBsZSBub25jZQ==` has the answer `s3pPLMBiTxaQ9kYGzzhZRbK+xOo=` |
| `share/Watcher`, new | One reader: the 8 ms step, the limit of 32,768 bytes, its reports, the status |
| `share/HttpRequest` | Keeps the headers `Upgrade`, `Sec-WebSocket-Key`, `Origin` and `Host` |
| `share/VideoServer` | The path `stream` goes to a `Watcher`, at most 4. `watching()` counts them. `connect-src` as above |
| `share/PictureShare` | Closes with 1001. Announces the name with `NsdManager` while sharing. Makes the status from `ReceiverState` |
| `assets/share/page.js` | Reads the stream and draws it. The planned phone page of the viewer has a row reader and a WebGL drawing to take over |
| `FrameShots`, `Shot`, `ShotSource`, path `picture` | Removed |

`ReceiverState.Phase` becomes `state`: `SHOWING` is `picture`, `SCANNING` is `searching`, `NO_VIDEO` and `NO_USB_VIDEO` are `no_picture`, the others are `no_board`.

One thing changes for people: contrast, noise filter and tint of the Android screen no longer reach the reader. It gets the picture of the board, in color.

## The other sources

**Computer.** Serves the same address in the local network, but only while sharing is on. The viewer itself still answers only the computer. The page of the viewer can hold the board, or a program can read the port, but not both at once.

**ESP32-S3 beside the C5, later.** It needs a shelf of 24 kB for 240x180 (C) and the [WebSocket server](https://docs.espressif.com/projects/esp-idf/en/v6.0/esp32s3/api-reference/protocols/esp_http_server.html) of ESP-IDF. Espressif states [20 Mbit/s of TCP](https://docs.espressif.com/projects/esp-idf/en/v6.0/esp32s3/api-guides/wifi-driver/wifi-performance-and-power-save.html) through the air of its laboratory (K); one reader needs 3.5 to 5.8.

- **Own Wi-Fi:** WPA2 with its own password. It has no screen for a code, so it keeps one key, made when it is installed and printed with the password. Holding its button makes a new key.
- **USB network card:** the same addresses over the cable. It must not offer itself as the way to the internet, or the iPhone may lose its mobile data (E).
- It has no other job, so it shares as soon as it has power. This is the only exception to "off until a person starts it".
- Without a screen it needs a search and a choice of channel from the reader. These come as new text messages in a later version.

## Example sessions

`ios/Fixtures` has three sessions made from the test picture that the board draws by itself. Color, faults and the other sizes are made up. Nothing was received by radio.

| File | Content |
| --- | --- |
| `fast-color.json` | 160x120 with color. The whole picture, then new rows, number 255 to 0, then other states |
| `sizes.json` | 160x120, 240x180, 320x240 with 8 bits, PAL 160x144 with color, then 160x240, 240x240 and 320x240 with color and both halves |
| `board-fast.stream`, `board-detail.stream` | The bytes of the board that the sessions are made from, one whole picture or more |
| `faults.json` | A wrong checksum, unknown flags, a row outside the picture, the mark inside a row, a color packet at the wrong place, a cut packet, an unknown message |

Play the `steps` in order. Each has one of these:

| Step | Meaning |
| --- | --- |
| `text` | A text message of the source |
| `binary` | A binary message, Base64 |
| `report` | The report that a reader sends if it draws now |
| `expect` with `state` | The status that the reader has now |
| `expect` with `greySha256` | Width and height, SHA-256 of the grey levels (one byte a pixel, row by row, 0 for missing rows), and `points` as x, y, R, G, B. A difference of 1 is fine |

`python3 ios/Fixtures/test_sessions.py` checks them with a reader of its own. `make_sessions.py` writes them again.

## What has been tried

- **M, on one computer:** a small source with these rules, 47 pictures/s with color. WebKit and Chromium drew 60 times a second. From sending a message to its report: 9 to 11 ms in the middle, 18 to 108 ms at the longest, in eight runs of 5 s on a busy computer. The end of sharing, a wrong key, a foreign page, a fifth reader and a silent reader ended as described.
- **M:** the row reader of the viewer reads the three sessions with the expected grey levels.
- **Not tried:** a real iPhone or Android phone, a real Wi-Fi, the lookup by name, the camera, an S3, heat and battery.
- **How to measure the network part later:** the source notes when it sent a byte and when a report covers it. The time between is the way there, the drawing and the way back.

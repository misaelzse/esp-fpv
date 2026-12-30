# ESP32-C5 USB measurements

[English](#english) · [Español](#español)

## English

### usbvideo23

The C5 generated its own **NTSC test card**. The first two numeric columns come from the receiver's USB reports. The last columns come from replaying the recorded streams through the viewer and an independent row counter. A complete picture contains each of the 240 rows at least once with the same sequence number. The interior count omits the first and last sequence of each continuous format.

| Test card | Rows/s | kB/s | Complete / observed | Complete interior | CRC errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fast · 160 × 240 · 4 bits | 7,189 | 661 | 209 / 211 | 209 / 209 | 0 |
| Detail · 240 × 240 · 4 bits | 4,794 | 633 | 139 / 141 | 139 / 139 | 0 |
| Sharp · 320 × 240 · 4 bits | 4,796 | 825 | 138 / 140 | 138 / 138 | 0 |
| Automatic · 160 then 240 wide · 4 bits | — | — | 153 / 156 | 152 / 152 | 0 |
| Sharp · 320 × 240 · 8 bits | 3,081 | 1,023 | 19 / 127 | 19 / 125 | 0 |

- At 4 bits, the three fixed sizes delivered **30.0, 20.0 and 20.0 row-equivalent pictures/s** to the nearest tenth. NTSC sends 60 fields/s. Fast interleaves two fields per picture, Detail and Sharp interleave three. Screen updates depend on USB timing and browser workload.
- At 8 bits the port refused 1,794 rows in that run. CRC only covers packets that arrive. The 4-bit fixed runs had zero refused rows.
- The test pattern contained **zero color packets**. With 40 color cells every fourth field row, the [firmware calculation](../video/firmware/src/vidmode.c) gives 756, 696 and 888 kB/s at 4 bits. The color tests in Chromium and WebKit feed synthetic packets, interrupt color at 320 pixels and check its return. A live camera can still introduce noise, motion and color drift.
- To check your own files, run `node web/tests/replay-fields.mjs *.stream` from the repository root. It compares complete pictures and row coverage without USB, timestamps or image exports. Use `node web/tests/colors.cjs chromium` for the synthetic color check.

### Previous Air75 captures

The XIAO ESP32-C5 received analog NTSC video from a BETAFPV Air75 on R3. The same Mac recorded the bytes and arrival times from the USB port. The five runs in this table use 160 × 120 at 4 bits per brightness sample. The runs took place at different times. Reception and scene content also changed.

| USB build | Seconds | USB bytes | Valid brightness rows | CRC errors | Row-equivalent Hz |
| --- | ---: | ---: | ---: | ---: | ---: |
| v4 | 9.9947 | 993,320 | 9,920 | 1 | 8.27 |
| v10 | 7.9999 | 2,085,623 | 22,081 | 0 | 23.00 |
| v11 | 7.9994 | 2,251,606 | 23,730 | 0 | 24.72 |
| v14 | 7.9997 | 2,936,203 | 28,110 | 0 | 29.28 |
| v21 Fast | 11.9998 | 8,782,381 | 83,761 | 0 | 58.17 |

The rate counts valid brightness rows divided by height and duration. USB bytes include status messages and, for v14, 6,608 color packets. The full v14 capture averaged 367.0 kB/s using 1,000 bytes per kB. The rate describes data received. The next table shows how much of each picture arrived.

| USB build | Picture numbers | All 120 rows | At least 108 rows | Median rows |
| --- | ---: | ---: | ---: | ---: |
| v4 | 163 | 0 | 0 | 66 |
| v10 | 207 | 1 | 65 | 98 |
| v11 | 220 | 2 | 68 | 96 |
| v14 | 268 | 3 | 82 | 94.5 |
| v21 Fast | 651 | 646 | 649 | 120 |

For each consecutive picture number, each brightness row counts once. The count includes the first and last partial pictures. Sequence numbers wrap at 255. Missing rows may keep their previous contents in the viewer. Camera-to-screen delay is not specified.

### What the v21 capture shows

The Fast run used `5.0.0-usbvideo21` on R3, 5732 MHz. The USB stream averaged **731.9 kB/s** and included 20,569 color packets. Of the 83,761 valid brightness rows, 5,818 repeated a row for the same picture number. The throughput figure counts them all. The coverage figure counts each row once. A complete picture can still contain artifacts or missing color.

- Including the ends of the recording, 646 / 11.9998 = **53.83 complete pictures per second** at USB. Excluding the first and last picture IDs leaves 645 complete out of 649. The same rule on v14 leaves 3 out of 266.
- A second, shorter Fast capture lasted 0.9966 s and contained 41 complete pictures out of 44. It is too short to estimate a sustained rate.
- The separate 7.6327 s recording at 240 pixels wide contains two formats. At 240 × 180, 149 of 150 pictures were complete. At 240 × 216 one of two was complete. The recording had zero color packets. Counting each format at its own height gives 21.04 row-equivalent Hz overall. Per-format timing is unknown.

The runs represent different scenes and firmware builds. They cannot isolate which change improved reception.

### Check another recording

Run the [counter](../web/tests/recording.mjs) from the repository root with Node.js 20 or newer. The optional text file has one line per USB read with elapsed seconds from capture start and the number of bytes, separated by a space. The last timestamp determines the duration. Without a clock the counter reports coverage only. Use `--by-size` when dimensions, video standard or bit depth change. The `interior` counts omit the two edge pictures of each continuous run.

```sh
node web/tests/recording.mjs video.bin video.times
node web/tests/recording.mjs --by-size video.bin video.times
node web/tests/recording.mjs web/sample.stream
node --test web/tests/recording.test.mjs
```

The included `sample.stream` is a synthetic test card. The counter uses the same decoder as the viewer. It reads files locally without opening a camera or USB port.

### Refresh by build

**Refresh** counts valid brightness rows per second divided by picture height. Conditions varied between runs.

| XIAO ESP32-C5, Mac, NTSC, 4 bits | Refresh | USB | Median rows |
| --- | ---: | ---: | ---: |
| Test card, 160 × 120 | 46.6 Hz | 515 kB/s | 106 of 120 |
| Test card, 240 × 180 | 28.3 Hz | 673 kB/s | 160 of 180 |
| Test card, 320 × 240 | 17.1 Hz | 706 kB/s | 169 of 240 |
| Air75, R3, color, 160 × 120 · v14 | 29.3 Hz | 367 kB/s | 94.5 of 120 |
| Air75, R3, color, 160 × 120 · v21 Fast | 58.2 Hz | 732 kB/s | 120 of 120 |

[USB format](usb-video.md) · [Receiver measurements](../video/firmware/README.md) · [Back to esp-fpv](../README.md#english)

## Español

### Carta de ajuste de usbvideo23

La C5 generó su propia **carta NTSC**. Las primeras dos columnas numéricas vienen de los informes USB del receptor. Las últimas se obtuvieron al reproducir las capturas USB con el visor y con un contador de filas independiente. Una imagen completa recibió las 240 filas al menos una vez bajo el mismo número de secuencia. El recuento interior excluye la primera y la última secuencia de cada tramo con formato constante.

| Carta de ajuste | Filas/s | kB/s | Completas / observadas | Interiores completas | Errores CRC |
| --- | ---: | ---: | ---: | ---: | ---: |
| Rápido · 160 × 240 · 4 bits | 7 189 | 661 | 209 / 211 | 209 / 209 | 0 |
| Detalle · 240 × 240 · 4 bits | 4 794 | 633 | 139 / 141 | 139 / 139 | 0 |
| Nítido · 320 × 240 · 4 bits | 4 796 | 825 | 138 / 140 | 138 / 138 | 0 |
| Automático · ancho de 160 a 240 · 4 bits | — | — | 153 / 156 | 152 / 152 | 0 |
| Nítido · 320 × 240 · 8 bits | 3 081 | 1 023 | 19 / 127 | 19 / 125 | 0 |

- A 4 bits, los tres tamaños fijos entregaron **30,0, 20,0 y 20,0 imágenes equivalentes por segundo**, redondeadas a una décima. En NTSC llegan 60 campos por segundo. Rápido intercala dos campos por imagen y los otros dos tamaños intercalan tres. El refresco de pantalla también depende del USB y del navegador.
- A 8 bits, el puerto rechazó 1 794 filas en esta prueba. El CRC solo comprueba los paquetes recibidos. En los tres tamaños fijos a 4 bits hubo cero filas rechazadas.
- La carta contenía **cero paquetes de color**. Con 40 muestras de color cada cuatro filas del campo, el [cálculo del firmware](../video/firmware/src/vidmode.c) da 756, 696 y 888 kB/s a 4 bits. Las pruebas de Chromium y WebKit mandan paquetes sintéticos, interrumpen el color a 320 píxeles y verifican su regreso. Una cámara real puede introducir ruido, movimiento y cambios de tono.
- Para comprobar tus propios archivos, ejecutá `node web/tests/replay-fields.mjs *.stream` desde la raíz del repositorio. Compara las imágenes completas y las filas sin usar USB, marcas de tiempo ni exportar imágenes. Para probar color sintético usá `node web/tests/colors.cjs chromium`.

### Capturas anteriores del Air75

La XIAO ESP32-C5 recibió video analógico NTSC de un BETAFPV Air75 en R3. La misma Mac registró los bytes y los tiempos de llegada por USB. Las cinco tomas de esta tabla usan 160 × 120 a 4 bits por muestra de brillo. Las pruebas se hicieron en distintos momentos. También cambiaron la recepción y el contenido de la escena.

| Versión USB | Segundos | Bytes por USB | Filas de brillo válidas | Errores CRC | Hz equivalentes por filas |
| --- | ---: | ---: | ---: | ---: | ---: |
| v4 | 9,9947 | 993 320 | 9 920 | 1 | 8,27 |
| v10 | 7,9999 | 2 085 623 | 22 081 | 0 | 23,00 |
| v11 | 7,9994 | 2 251 606 | 23 730 | 0 | 24,72 |
| v14 | 7,9997 | 2 936 203 | 28 110 | 0 | 29,28 |
| v21 Rápido | 11,9998 | 8 782 381 | 83 761 | 0 | 58,17 |

La frecuencia se calcula dividiendo las filas de brillo válidas por la altura de la imagen y por la duración. El total por USB incluye mensajes de estado y, en v14, 6 608 paquetes de color. El promedio de toda la captura v14 fue de 367,0 kB/s con 1 000 bytes por kB. Esa frecuencia describe los datos recibidos. La tabla siguiente muestra cuánto llegó de cada imagen.

| Versión USB | Números de imagen | Las 120 filas | Al menos 108 filas | Mediana de filas |
| --- | ---: | ---: | ---: | ---: |
| v4 | 163 | 0 | 0 | 66 |
| v10 | 207 | 1 | 65 | 98 |
| v11 | 220 | 2 | 68 | 96 |
| v14 | 268 | 3 | 82 | 94,5 |
| v21 Rápido | 651 | 646 | 649 | 120 |

Por cada número de imagen consecutivo se cuenta una sola vez cada fila de brillo. Se incluyen las imágenes parciales del inicio y del final. La numeración vuelve a cero después de 255. Si falta una fila, el visor puede conservar el contenido anterior. Demora de la cámara a la pantalla sin especificar.

### Qué muestra la captura v21

La toma en modo Rápido usó `5.0.0-usbvideo21` en R3, 5732 MHz. El flujo USB promedió **731,9 kB/s** e incluyó 20 569 paquetes de color. De las 83 761 filas de brillo válidas, 5 818 repetían una fila con el mismo número de imagen. El cálculo de caudal incluye todas. Para medir la cobertura contamos cada fila una sola vez. Una imagen completa puede tener defectos o carecer de color en algunas zonas.

- Al incluir los extremos de la captura, 646 / 11,9998 = **53,83 imágenes completas por segundo** en el USB. Al quitar el primer y el último número de imagen quedaron 645 completas de 649. Con el mismo criterio, en v14 quedaron 3 de 266.
- Una segunda toma en modo Rápido duró 0,9966 s y tuvo 41 imágenes completas de 44. Fue demasiado corta para estimar una tasa sostenida.
- La grabación de 7,6327 s con 240 píxeles de ancho contiene dos formatos. En 240 × 180 llegaron completas 149 de 150 imágenes. En 240 × 216 llegó completa una de dos. No se recibieron paquetes de color. Al usar la altura de cada formato se obtienen 21,04 Hz equivalentes por filas para toda la captura. Se desconoce el tiempo de cada formato por separado.

El contenido de la escena y el firmware variaron entre pruebas. Eso impide atribuir la mejora a un cambio en particular.

### Comprobar otra grabación

Ejecutá el [contador](../web/tests/recording.mjs) desde la raíz del repositorio con Node.js 20 o posterior. El archivo de tiempos es opcional. Cada línea contiene los segundos desde el inicio de la captura y los bytes de una lectura USB, separados por un espacio. El último tiempo determina la duración. Sin tiempos, el contador informa la cobertura. Usá `--by-size` si cambian el tamaño, la norma o los bits por muestra. El campo `interior` excluye las dos imágenes de los extremos de cada tramo continuo.

```sh
node web/tests/recording.mjs video.bin video.times
node web/tests/recording.mjs --by-size video.bin video.times
node web/tests/recording.mjs web/sample.stream
node --test web/tests/recording.test.mjs
```

El archivo `sample.stream` incluido es una carta de ajuste sintética. El contador usa el mismo decodificador que el visor. Lee archivos locales sin abrir la cámara ni el puerto USB.

### Refresco por versión

El **refresco** se calcula dividiendo las filas de brillo válidas por segundo por la altura de la imagen. Las condiciones variaron entre pruebas.

| XIAO ESP32-C5, Mac, NTSC, 4 bits | Refresco | USB | Mediana de filas |
| --- | ---: | ---: | ---: |
| Carta de ajuste, 160 × 120 | 46,6 Hz | 515 kB/s | 106 de 120 |
| Carta de ajuste, 240 × 180 | 28,3 Hz | 673 kB/s | 160 de 180 |
| Carta de ajuste, 320 × 240 | 17,1 Hz | 706 kB/s | 169 de 240 |
| Air75, R3, color, 160 × 120 · v14 | 29,3 Hz | 367 kB/s | 94,5 de 120 |
| Air75, R3, color, 160 × 120 · v21 Rápido | 58,2 Hz | 732 kB/s | 120 de 120 |

[Formato USB](usb-video.md#español) · [Mediciones del receptor](../video/firmware/README.md#español) · [Volver a esp-fpv](../README.md#español)

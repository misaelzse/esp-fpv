# ESP32-C5 USB measurements

[English](#english) · [Español](#español)

## English

The XIAO ESP32-C5 received analog NTSC video from a BETAFPV Air65 on R3. The same Mac recorded the bytes and arrival times from the USB port. Each run includes startup and uses 160 × 120 at 4 bits per brightness sample. The runs took place at different times. Reception and scene content also changed.

![Row-equivalent refresh rate by receiver build](media/usb-rates.svg)

| USB build | Seconds | USB bytes | Valid brightness rows | CRC errors | Row-equivalent Hz |
| --- | ---: | ---: | ---: | ---: | ---: |
| v4 | 9.9947 | 993,320 | 9,920 | 1 | 8.27 |
| v10 | 7.9999 | 2,085,623 | 22,081 | 0 | 23.00 |
| v11 | 7.9994 | 2,251,606 | 23,730 | 0 | 24.72 |
| v14 | 7.9997 | 2,936,203 | 28,110 | 0 | 29.28 |

The rate counts valid brightness rows divided by height and duration. USB bytes include status messages and, for v14, 6,608 color packets. The full v14 capture averaged 367.0 kB/s using 1,000 bytes per kB. The rate describes data received. The next table shows how much of each picture arrived.

| USB build | Picture numbers | All 120 rows | At least 108 rows | Median rows |
| --- | ---: | ---: | ---: | ---: |
| v4 | 163 | 0 | 0 | 66 |
| v10 | 207 | 1 | 65 | 98 |
| v11 | 220 | 2 | 68 | 96 |
| v14 | 268 | 3 | 82 | 94.5 |

For each consecutive picture number, each brightness row counts once. The count includes the first and last partial pictures. Sequence numbers wrap at 255. Missing rows may keep their previous contents in the viewer. Camera-to-screen delay is not specified.

### Check another recording

Run the [counter](../web/tests/recording.mjs) from the repository root with Node.js 20 or newer. The optional text file has one line per USB read with elapsed seconds from capture start and the number of bytes, separated by a space. The last timestamp determines the duration. Without a clock the counter reports coverage only. Split recordings at size changes.

```sh
node web/tests/recording.mjs video.bin video.times
node web/tests/recording.mjs web/sample.stream
node --test web/tests/recording.test.mjs
```

The included `sample.stream` is a synthetic test card. The counter uses the same decoder as the viewer. It reads files locally without opening a camera or USB port.

[USB format](usb-video.md) · [Receiver measurements](../video/firmware/README.md) · [Back to esp-fpv](../README.md#english)

## Español

La XIAO ESP32-C5 recibió video analógico NTSC de un BETAFPV Air65 en R3. La misma Mac registró los bytes y los tiempos de llegada por USB. Cada toma incluye el arranque y usa 160 × 120 a 4 bits por muestra de brillo. Las pruebas se hicieron en distintos momentos. También cambiaron la recepción y el contenido de la escena.

![Frecuencia equivalente por filas para cada versión del receptor](media/usb-rates.svg)

| Versión USB | Segundos | Bytes por USB | Filas de brillo válidas | Errores CRC | Hz equivalentes por filas |
| --- | ---: | ---: | ---: | ---: | ---: |
| v4 | 9,9947 | 993 320 | 9 920 | 1 | 8,27 |
| v10 | 7,9999 | 2 085 623 | 22 081 | 0 | 23,00 |
| v11 | 7,9994 | 2 251 606 | 23 730 | 0 | 24,72 |
| v14 | 7,9997 | 2 936 203 | 28 110 | 0 | 29,28 |

La frecuencia se calcula dividiendo las filas de brillo válidas por la altura de la imagen y por la duración. El total por USB incluye mensajes de estado y, en v14, 6 608 paquetes de color. El promedio de toda la captura v14 fue de 367,0 kB/s con 1 000 bytes por kB. Esa frecuencia describe los datos recibidos. La tabla siguiente muestra cuánto llegó de cada imagen.

| Versión USB | Números de imagen | Las 120 filas | Al menos 108 filas | Mediana de filas |
| --- | ---: | ---: | ---: | ---: |
| v4 | 163 | 0 | 0 | 66 |
| v10 | 207 | 1 | 65 | 98 |
| v11 | 220 | 2 | 68 | 96 |
| v14 | 268 | 3 | 82 | 94,5 |

Por cada número de imagen consecutivo se cuenta una sola vez cada fila de brillo. Se incluyen las imágenes parciales del inicio y del final. La numeración vuelve a cero después de 255. Si falta una fila, el visor puede conservar el contenido anterior. Demora de la cámara a la pantalla sin especificar.

### Comprobar otra grabación

Ejecutá el [contador](../web/tests/recording.mjs) desde la raíz del repositorio con Node.js 20 o posterior. El archivo de tiempos es opcional. Cada línea contiene los segundos desde el inicio de la captura y los bytes de una lectura USB, separados por un espacio. El último tiempo determina la duración. Sin tiempos, el contador informa la cobertura. Separá las grabaciones cuando cambie el tamaño de la imagen.

```sh
node web/tests/recording.mjs video.bin video.times
node web/tests/recording.mjs web/sample.stream
node --test web/tests/recording.test.mjs
```

El archivo `sample.stream` incluido es una carta de ajuste sintética. El contador usa el mismo decodificador que el visor. Lee archivos locales sin abrir la cámara ni el puerto USB.

[Formato USB](usb-video.md#español) · [Mediciones del receptor](../video/firmware/README.md#español) · [Volver a esp-fpv](../README.md#español)

# ESP-FPV · USB · Waveshare C5 LCD 1.47

[English](#english) · [Español](#español) · [Measured results / Mediciones](#measurements--mediciones) · [Setup / Configuración](README.md)

## English

The LCD board receives the picture and drives its own screen on USB power. The optional browser panel uses the same USB-C cable for data. It connects locally using Web Serial. The board's [USB Serial/JTAG controller](https://docs.espressif.com/projects/esp-idf/en/stable/esp32c5/api-guides/usb-serial-jtag-console.html) supports serial communication and debugging. The browser handles preview and file transfer directly. A computer will not mount a drive or discover a webcam.

1. Open **C5 display** in ESP-FPV and select **Connect USB**. Wait for a channel and frequency. The boot logo can appear before tuning is available. Close other serial monitors.
2. In **Control**, click a channel to hold it, or scan. Unsaved changes last until reset. **Video** temporarily uses 4:3 on both screens. With no source, end the scan and click **Test picture · 12 s**. With live video you can start and stop a recording on the C5. Wait for **Guardado** before switching modes or removing power.
3. **Files** pauses picture output. Choose a recording to download it, or cancel. An incomplete transfer never generates a download. You can refresh the list and try again. Exit with **Control** or one BOOT tap. Closing the tab automatically ends the temporary mode if the C5 stays powered.

If the serial connection drops while a recording is active, check the LCD and stop recording there. Pulling the only power cable interrupts the write. Files requires a mounted microSD. It ignores unrelated files. Formatting is separate and destructive. It is never part of connecting, watching or downloading.

## Español

La C5 muestra la imagen por sí sola con alimentación USB. El visor opcional usa el mismo cable USB-C de datos y se conecta localmente por Web Serial. El [controlador USB Serial/JTAG](https://docs.espressif.com/projects/esp-idf/en/stable/esp32c5/api-guides/usb-serial-jtag-console.html) de la placa ofrece comunicación serie y depuración. La vista de video y la copia se hacen en el navegador. La computadora no monta un disco ni detecta una cámara web.

1. Abrí **Pantalla C5** en ESP-FPV y pulsá **Conectar por USB**. Esperá a ver el canal y la frecuencia. El logo puede aparecer antes de que el receptor termine de arrancar. Cerrá otros monitores serie.
2. En **Control**, elegí un canal para fijarlo o iniciá la búsqueda. Los cambios sin guardar duran hasta el reinicio. **Video** muestra la imagen temporalmente en 4:3 en ambas pantallas. Sin señal, frená el barrido y elegí **Probar imagen · 12 s**. Con video en vivo podés iniciar y detener una grabación en la C5. Esperá **Guardado** antes de cambiar de modo o cortar la alimentación.
3. **Archivos** pausa la imagen. Elegí una grabación para descargarla. Podés cancelar, actualizar la lista y volver a intentar. Si faltan datos, el visor descarta la copia incompleta. Para salir, volvé a **Control** o tocá BOOT una vez. Al cerrar la pestaña, la C5 sale del modo temporal si sigue alimentada.

Si se corta la conexión mientras grabás, comprobá el estado en la pantalla y frená la grabación ahí. Sacar el único cable de alimentación interrumpe la escritura. Archivos requiere una microSD montada y omite archivos ajenos. El formateo borra los datos y se solicita por separado. Conectar, mirar y descargar nunca lo activan.

## Protocol / Protocolo

| USB | English | Español |
| --- | --- | --- |
| `LCD_STATE v=1 … media=1 mode=N sent=N drops=N` | Wait for a complete beacon. Missing extension means Control only. | Esperá el estado completo. Sin la extensión solo se habilita Control. |
| `:MODE CONTROL` · `:MODE VIDEO` · `:MODE FILES` | Modes 0, 1 and 2. Wait for the ACK and actual mode. | Modos 0, 1 y 2. Esperá la confirmación y el modo informado por la C5. |
| `:KEEP` | The viewer refreshes temporary modes every 2 s when idle. The board releases them after 7 s of silence. | El visor renueva los modos temporales cada 2 s si está libre. Tras 7 s sin recibir mensajes, la placa vuelve a Control. |
| `:TEST` | The browser offers the moving pattern while Video is idle. | El visor ofrece la carta en movimiento en Video cuando no hay señal ni búsqueda. |
| `:LIST 0` | Use the next cursor from `LCD_LIST`. Up to eight completed clips per page. | Usá el cursor siguiente de `LCD_LIST`. Hasta ocho grabaciones terminadas por página. |
| `:READ 00002 0` · `:CLOSE` | Example file number and byte offset. Request up to 32 KiB at a time. No arbitrary paths or writes. | Ejemplo de número de archivo y posición en bytes. Pedí hasta 32 KiB por vez. Solo se leen grabaciones por número. |

`LCD_DATA V|F id offset total crc32 base64` carries at most 512 bytes. The four numbers are eight lowercase hexadecimal digits each. CRC-32/ISO-HDLC covers the ASCII header from the type through the total, inclusive, followed by the raw bytes. Corrupt pictures are skipped. An incomplete read-only range can be requested up to three times. The browser checks the AVI header, index, every JPEG boundary and exact byte count before saving.

Cada línea `LCD_DATA` lleva hasta 512 bytes. Los cuatro números se escriben con ocho dígitos hexadecimales en minúscula. El CRC-32/ISO-HDLC cubre el encabezado ASCII desde el tipo hasta el total inclusive, seguido de los bytes originales. Se descartan cuadros dañados. Los bloques de lectura incompletos admiten hasta tres intentos. El navegador comprueba cabecera, índice, límites de cada JPEG y cantidad de bytes antes de guardar el AVI.

## Local 4:3 color / Color local en 4:3

Waveshare C5 LCD 1.47 · [LCD firmware 5.0.0-lcd1](image/SHA256SUMS) · 2026-12-29

For direct viewing, select **Control**, **4:3** and **Color**. The LCD smooths the two color components over a 3 × 3 neighborhood of color cells within the same field. It keeps the original brightness samples for text and thin lines. A missing color burst stays uncolored. Wide, gray, the test card, USB Video and recording bypass this filter. Comparing Control with Video changes both the color filter and the thin-stroke processing.

Para verlo en la placa, elegí **Control**, **4:3** y **Color**. La pantalla promedia los dos componentes de color en grupos de 3 × 3 celdas del mismo campo. Conserva las muestras de brillo de las letras y líneas finas. Si falta la referencia de color, el grupo queda en gris. El filtro queda inactivo en Ancho, grises, la carta, Video USB y grabación. Al comparar Control con Video también cambia la recuperación de trazos finos.

| Generated NTSC / NTSC generado | Original CbCr RMS | Filtered / Filtrado | Error reduction / Reducción del error |
| --- | ---: | ---: | ---: |
| 12 dB | 22.87 | 13.59 | 41% |
| 20 dB | 16.08 | 11.70 | 27% |
| 31 dB | 14.45 | 11.20 | 22% |

The host test runs four generated frames per noise level through the receiver, using the scene in the `lcd_picture` test fixture at `8bbdaad`. The error is the root mean square difference of both color components relative to the reference across the 229 × 172 active pixels. At 12 dB the mean absolute luma error in the bottom 40 rows changed from 13.25 to 13.27. Smoothing can soften small saturated objects. These figures only measure this synthetic scene.

La prueba de escritorio pasa por el receptor cuatro cuadros generados por nivel de ruido, con la escena de prueba `lcd_picture` de `8bbdaad`. El error es la raíz del promedio de las diferencias al cuadrado de ambos componentes de color con la referencia en los 229 × 172 píxeles activos. A 12 dB el error absoluto medio del brillo en las 40 filas inferiores pasó de 13,25 a 13,27. El suavizado puede restar intensidad a objetos chicos de colores saturados. Estas cifras corresponden solo a esa escena sintética.

| Board test / Placa | Result / Resultado |
| --- | --- |
| Control · manual tuning / sintonía manual | 48/48 · median / mediana 63.5 ms · max 116 ms |
| Control · stop scan / frenar búsqueda | A1 111 ms · B2 118 ms |
| Startup scan steps / Pasos recibidos al arrancar | 48/48 · B1 → R1…L8 → B1 |
| Video · browser test pattern / carta en navegador | 19.6–21.6 fps · Chromium |
| Files · earlier test clip / Archivos · prueba anterior | 408,872 bytes · MJPEG 224 × 168 · 114 frames / cuadros · identical SHA-256 / SHA-256 idéntico |
| First Control beacon after silence / Primer aviso de Control tras el silencio | Files 7.83 s · Video 8.53 s |

The start-up test uses the saved B1 profile. A separate USB test used a local bridge between Chromium and the physical board. The copy test reads a previously recorded test card. No formatting or new recording is required. Live analog video on the LCD was checked by eye. This page has no measurement of its range or sensitivity.

La prueba de arranque usa el perfil guardado B1. La prueba USB usó un puente local entre Chromium y la placa real. La copia lee una carta de prueba grabada antes. Se puede repetir sin formatear ni iniciar otra grabación. El video analógico en vivo se comprobó a la vista en la pantalla. Esta página no tiene mediciones de alcance ni de sensibilidad.

## Row loss / Pérdida de filas

**Why the shipped version stayed.** Three instrumented versions ran the same generated NTSC lines in RAM on one C5, paced by the board's DMA. The shipped processing path lost the fewest rows in every pass. In the first 4:3 pass it lost 301 of 56,416 expected rows at 29.968 fps. Rebuilt rows can count toward a completed frame, so frame rate alone can hide missing detail.

**Por qué conservamos esta versión.** Probamos tres versiones instrumentadas con las mismas líneas NTSC generadas en RAM en una C5, al ritmo del DMA de la placa. La versión elegida perdió menos filas en las seis pasadas. En la primera prueba en 4:3 faltaron 301 de las 56.416 filas esperadas a 29,968 fps. Un cuadro completo puede contener filas reconstruidas. Por eso, mirar solo los cuadros por segundo puede ocultar pérdidas de detalle.

| Input / Entrada | Shipped / Publicada (`tint`) | Trial 1 / Prueba 1 (`v1`) | Trial 2 / Prueba 2 (`mix`) |
| --- | ---: | ---: | ---: |
| 4:3 | 0.534% | 5.127% | 3.821% |
| Drift / Deriva | 0.549% | 15.236% | 3.721% |
| Dark / Oscura | 0.657% | 9.308% | 4.867% |
| Stripes / Franjas · 145 IRE | 0.517% | 24.675% | 23.771% |
| Wide / Ancho | 1.301% | 32.680% | 31.678% |
| 4:3 repeat / Repetición | 0.708% | 6.171% | 5.535% |

[18 sets of counters / 18 series de contadores](../../../docs/lcd147/measurements.json) · [Picture diagnostics](../../../docs/c5-lcd.md#diagnostics) · [Diagnóstico de imagen](../../../docs/c5-lcd.md#diagnóstico)

Each 12-second pass excludes the first partial interval. The percentages use totals over the remaining 8 or 9 complete intervals, before interpolation, calculated as `100 × lost / (172 × target)`. No SPI errors or overruns appeared in these intervals. The bench test covers processing and display timing. It excludes RF lock, USB video and recording. Separately, the observer saw a clearer picture without visible streaks during a short B1 check in 4:3. That observation does not establish performance under other signal conditions.

Cada pasada duró 12 segundos. Se descartó el primer intervalo parcial y se sumaron los 8 o 9 intervalos completos restantes. Los porcentajes se calculan antes de interpolar mediante `100 × lost / (172 × target)`. En esos intervalos no se registraron errores SPI ni desbordes. La prueba cubre el procesamiento y los tiempos de pantalla. Quedan fuera el sincronismo por radio, el video USB y la grabación. En otra prueba visual breve en B1 y 4:3 se vio la imagen más clara y sin rayitas. Falta comprobar cómo se ve con otras condiciones de señal.

**Scan recovery.** If a candidate such as E7 arrives without the intermediate USB messages, the viewer clears the previous channel's signal bar and waits for fresh video lock before enabling Record. The [simulated port test](../../../web/tests/display.cjs) also covers the return to B1.

**Al terminar una búsqueda.** Si llega un candidato como E7 sin avisos USB intermedios, el visor borra la barra del canal anterior y espera una nueva confirmación de video antes de habilitar Grabar. La [prueba con puerto simulado](../../../web/tests/display.cjs) también cubre el regreso a B1.

## Measurements / Mediciones

Waveshare C5 LCD 1.47 · ESP-IDF `25fe69f9` · 2026-12-29 · receiver `27fa8ed`

| Check / Prueba | Result / Resultado |
| --- | --- |
| LCD 4:3 · internal pattern / carta interna | 325 frames / cuadros · 29.96 fps · 255 repaired rows / filas reconstruidas |
| LCD wide / Ancho · internal pattern / carta interna | 322 frames / cuadros · 29.73 fps · 281 repaired rows / filas reconstruidas |
| USB 4:3 · internal pattern / carta interna | 206 JPEG · 224 × 168 · 10 s · 1,438 packets / paquetes · 0 CRC errors / errores |
| Browser download / Descarga en navegador | 408,872 bytes · 114 MJPEG frames / cuadros · identical SHA-256 / SHA-256 idéntico |
| Manual tuning / Sintonía manual | 48/48 · median ACK / mediana 63 ms · max 121 ms |
| Hold during scan / Frenar durante el barrido | A1 · 113 ms · B2 · 60 ms |
| Return to Control after lost heartbeat / Retorno a Control sin conexión | First beacon / Primer aviso · Files 7.80 s · Video 7.47 s |
| Simulated NTSC signal / Señal NTSC simulada | 672/672 white 16 × 1 strokes / trazos blancos at 31 dB and / y 14 dB · 0 changes to control rows / cambios en las filas de control |

**Test limits.** The test card runs after demodulation. The two LCD runs cover about 10.8 s each, with zero SPI errors. The USB run is separate. Chromium used a local serial test adapter with real board data. The download used a previously recorded test pattern. The timing numbers describe this bench only. They do not measure radio latency or confirm the appearance of live RF video.

**Límites de la prueba.** La carta se genera después de demodular. Las dos mediciones de la pantalla duraron unos 10,8 s cada una, con cero errores SPI. La prueba USB fue independiente. Chromium usó un adaptador serie local de prueba con datos de la C5 física. La descarga usó una carta grabada previamente. Los tiempos corresponden a este banco. Estos tiempos no miden la latencia por radio ni la apariencia de la imagen real.

The receiver now samples the same field grid on every capture, blends neighboring horizontal samples in 4:3 and interpolates short gaps within one field. A separate probe for thin white strokes runs only on direct NTSC 4:3. Wide, PAL, USB and recording skip that probe. Compare on the same channel in Control first, then Video. A phone camera filming the panel introduces a second refresh cycle.

El receptor usa la misma grilla entre campos, combina muestras horizontales vecinas en 4:3 y reconstruye huecos cortos con datos del mismo campo. La recuperación adicional de trazos blancos finos se activa solo en NTSC directo en 4:3. Se omite en Ancho, PAL, USB y grabación. Compará el mismo canal primero en Control y después en Video. Filmar la pantalla con otro dispositivo agrega un segundo ciclo de refresco.

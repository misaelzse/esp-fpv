# esp-fpv · Video USB + Radio

[Español](#español) · [English](#english) · [Fuentes y pruebas / Sources and tests](#sources)

## Español

**Para banco.** El video por la C5 tiene retardo. Con una señal compatible también puede llegar color. No lo uses para volar. No hace falta una APK para este visor.

### Abrir

- En el paquete portátil, abrí `index.html` con Chrome. La muestra PAL y el código están dentro del archivo. Guardá `capturadora.html` en la misma carpeta si querés usar una capturadora.
- En la Mac, desde el código fuente podés hacer doble clic en `web/Abrir.command`. También podés ejecutar `node web/server.mjs` desde la raíz y abrir [el visor](http://127.0.0.1:8785/). El servidor sólo entrega los archivos del visor y escucha en la propia computadora. Se cierra con Ctrl+C.
- **Probar sin placa** muestra una carta de ajuste simulada. **Abrir .stream** lee una captura binaria de C5VRX de hasta 64 MiB, como la que guarda `host/c5vrx_usbcam.py --record`. No abre el USB. El archivo carece de marcas de tiempo para reproducir el ritmo original.

### Radio y enlace

Desde el inicio o arriba del video en vivo, tocá **Radio**, elegí la placa y conectá su puerto. Para usar solo la radio no hace falta conectar una C5. El monitor usa Web Serial en Chrome o Edge de escritorio. Android tiene su propia APK. Con una muestra o un archivo abierto se desactiva la radio.

| Placa | Qué hace |
| --- | --- |
| [ESP32-C6](http://127.0.0.1:8785/?radio=c6) | Escucha a la LiteRadio y el retorno del AIR65. Con la LiteRadio encendida, SB queda a tu izquierda y SC a tu derecha mirando los sticks. Podés cerrar el panel y ver el resumen sobre el video. **Desconectar** libera el puerto. |
| [ESP32-C3](http://127.0.0.1:8785/?radio=c3) | Mando de banco con firmware BENCH65 y USB nativo. |
| [ESP8266](http://127.0.0.1:8785/?radio=esp8266) | Segundo TX experimental, 4 MiB, 160 MHz y adaptador CH340 compatible. |

Al recibir una placa sin perfil, escribí la misma **frase ELRS** que usa tu equipo y pulsá **Enlazar**. Solo en la ESP8266 mantené **FLASH** apretado con la placa encendida mientras guardás. Soltalo cuando se confirme. Si la placa ya tiene un perfil, se conserva. La frase viaja por USB y el perfil queda en la placa, sin cifrado de flash. La web no guarda la frase. El guardado no modifica la LiteRadio ni el AIR65. El estado de enlace por aire aparece al recibir respuestas.

**TX de banco.** Sujetá tu AIR65 sin hélices y apagá la LiteRadio. Elegí una sola placa TX. Confirmá el banco y pulsá **Iniciar desarmado**. Los sticks se habilitan después de recibir las confirmaciones USB y del modelo. Al soltarlos vuelven al centro y el gas baja. La web mantiene el armado apagado. **Detener**, cerrar el panel, ocultar la pestaña o perder el foco corta la prueba. Consultá las [precauciones de Betaflight](https://betaflight.com/docs/wiki/guides/current/Safety).

### Idioma

Tocá **EN** o **ES** en la barra superior para cambiar de idioma sin interrumpir el video. También podés elegir **Español** o **English** en **Ajustes del visor → Idioma**. Al cambiar de entrada se conservan el idioma y los nombres originales de los dispositivos.

El visor abre en español la primera vez. Si el navegador permite guardar preferencias, recuerda tu elección en ese navegador. Los enlaces en [español](http://127.0.0.1:8785/?lang=es) e [inglés](http://127.0.0.1:8785/?lang=en) abren ese idioma para la visita. La preferencia sólo cambia si tocás uno de los dos idiomas en Ajustes.

### Buscar la imagen del dron

En la Mac podés [abrir el selector con la simulación](http://127.0.0.1:8785/?lang=es&demo=channels). En el paquete portátil, elegí **Probar sin placa** y tocá **Canales**. La simulación muestra una carta de ajuste y dos resultados de ejemplo. Funciona sin USB.

1. Con la C5 conectada, tocá **Buscar mi dron**. El visor pausa el video y muestra el progreso del barrido. Esperá la imagen. La señal por sí sola no identifica a tu dron.
2. Si la primera imagen se ve mal, **Probar otro** pasa al siguiente candidato disponible. Si se agotan los intentos, tocá **Buscar de nuevo**.
3. **Más** abre los favoritos, las seis bandas y **Última búsqueda**. También podés tocar el nombre del canal con la imagen visible. La C5 puede conservar la sintonía al reiniciarse. La capturadora UVC usa el canal de su receptor externo.
4. Las barras de señal abren **Localizar mi dron**. El valor va de 0 a 100. **≈** marca una estimación basada en la ganancia y **—** indica que faltan datos recientes. El tono opcional cambia de ritmo y altura según la intensidad. No mide distancia ni dirección.

### Velocidad y color

| Control | Qué cambia |
| --- | --- |
| **Rápido** | 160 × 120 en NTSC o 160 × 144 en PAL. Es el punto de partida para ver movimiento. En usbvideo14, el color de la señal requiere NTSC, 4 bits y una referencia de color estable. |
| **Detalle** | 240 × 180 en NTSC o 240 × 216 en PAL. Envía más píxeles en gris y puede bajar la fluidez. |
| **Ajustes → Más tamaños → Máximo** | 320 × 240 en NTSC o 320 × 288 en PAL. Permite leer detalles en gris con una actualización más lenta. |
| **Ajustes → Más tamaños → Automático** | Devuelve a la placa la elección del tamaño. El visor necesita una versión compatible y su informe de formato para mostrar estos controles. |
| **Imagen → Color de la señal** | Permite ver los tonos recibidos y ajustar la saturación. La imagen vuelve a gris si se pierden los datos de color. |
| **Imagen → Suavizar** | Reduce el ruido y el parpadeo. Se activa al comenzar la recepción en vivo. Podés apagarlo para comparar. |

El tamaño afecta a la sesión USB. La C5 confirma cada paso. **≈ fps** cuenta las filas nuevas que el visor dibuja por segundo y divide esa cantidad por la altura de la imagen. **Ajustes → Datos de video** muestra por separado la entrada USB y el visor. Si llega la misma fila varias veces antes de dibujar, solo se ve la última. Las filas pueden pertenecer a cuadros distintos. La tasa mide lo que se entrega al lienzo del navegador.

**Parcial** aparece si en 350 ms se renovó menos de la mitad de la imagen. Para evitar parpadeos, desaparece al recuperar el 65 %. **Pausa** indica que pasaron al menos 400 ms sin recibir filas. El visor conserva la imagen y, al llegar a 1,5 s sin datos, pasa a sin señal. Los avisos se revisan cada 250 ms. Cuando vuelve la imagen, el visor los actualiza en el primer redibujado.

**Foto**, **Grabar** y la detección usan el brillo original de la C5, en gris y sin filtros. La capturadora conserva el color de su propia fuente. Terminá de grabar antes de cambiar de resolución.

En **Ajustes → Datos de video**, **Filas en 100 ms** cuenta las posiciones distintas actualizadas por USB durante los últimos 100 ms. Por ejemplo, 120 / 120 indica que todas las filas recibieron datos recientes, aunque pertenezcan a cuadros diferentes. Si baja mientras el contador de filas válidas sigue subiendo, parte de la imagen queda atrasada. El cálculo se actualiza cuatro veces por segundo mientras el panel está abierto. La demora anterior a la recepción USB queda fuera de esa medición.

El color se calcula a partir de muestras independientes de brillo y color. **Suavizar** usa los píxeles vecinos y el tiempo desde la última actualización de la fila para seguir los bordes en movimiento. Conserva el blanco y negro del texto superpuesto.

Si se mueve un objeto y llega primero el brillo, el visor atenúa el color viejo antes de repartirlo entre píxeles y filas vecinas. Esto reduce la estela en los bordes. El área puede verse gris hasta que vuelva a llegar color. Si dos objetos tienen el mismo brillo, el visor puede conservar el tono anterior hasta recibir otra muestra o hasta que caduque a los 350 ms. Las fotos, la grabación y el detector siguen leyendo la señal original en escala de grises.

Terminá la grabación antes de cambiar de canal o buscar. Si se pierde una confirmación, el visor pide el estado y cancela el cambio si la C5 sigue sin contestar. Una búsqueda sin respuesta termina en el visor al cabo de 30 segundos. La **×** del visor cierra la entrada USB, pero la placa puede seguir un barrido ya iniciado.

### Favoritos

Abrí **Más** en vivo o **Canales** en la simulación y tocá la estrella para guardar el canal que figura arriba. Aunque estés mirando otra banda, la estrella guarda la última sintonía confirmada. Para quitarlo, volvé a tocar la estrella cuando esté sintonizado. Guardar o quitar un canal deja la sintonía intacta. Para cambiarla, tocá una tarjeta de **Favoritos**. Si hay muchas, deslizá la fila.

La lista usa el nombre completo del canal. R7 y F8 siguen siendo dos opciones, aunque ambos usan 5880 MHz. Podés prepararla en **Probar sin placa**. La simulación y la C5 comparten la lista en el mismo visor y navegador. Si el navegador bloquea el almacenamiento local, la lista se conserva sólo hasta cerrar o recargar la página.

### Detectar objetos

Con video, tocá **Imagen → Detectar objetos**. El recuadro muestra la categoría y la confianza del modelo. Subí **Confianza mínima** para ocultar resultados dudosos. El valor inicial es 50 %. La detección funciona con la C5, la capturadora y archivos de video compatibles.

[Probá el detector con una foto en escala de grises](http://127.0.0.1:8785/?demo=objects&lang=es) o elegí **Probar sin placa → Imagen → Probar detección con una foto**. Esa opción usa una foto de referencia en el formato PAL de 4 bits de la C5. El modelo calcula el resultado en el navegador. No se abre la cámara ni el USB.

El análisis es local y opcional. La aplicación toma hasta cuatro muestras por segundo, una por vez, sobre la imagen original. Las paletas, los controles y los recuadros quedan fuera de fotos y clips. El análisis se pausa sin señal o con la pestaña oculta. Al cerrar la entrada o restablecer la vista se apaga y se libera el modelo. El ruido, el movimiento y la poca luz pueden producir errores. Es una ayuda visual para el banco.

### Ver la imagen y ajustar el visor

El visor abre en la pantalla de la ESP32-C5. Para otra entrada, elegí **Capturadora USB** debajo de los dos botones principales. El botón de los deslizadores en el inicio y el engranaje durante la recepción abren **Ajustes del visor**. Ahí podés elegir el idioma, la conexión USB y los colores, y consultar los datos de video.

Los controles usan ámbar. Con la paleta inicial, el punto cian indica que llegan imágenes de una entrada en vivo. La muestra y los archivos locales llevan un punto naranja. Si preferís que el indicador en vivo también sea ámbar, elegí **Colores → Ámbar**.

- Cuando hay espacio en las bandas negras, los controles se ubican ahí para dejar la imagen despejada. Al llenar la pantalla vuelven a los laterales del video.
- Tocá el centro para ocultar o mostrar los controles y los recuadros. Esc vuelve a mostrarlos. La fuente y el aviso de uso en banco quedan visibles.
- Con la C5 o la simulación, tocá **Llenar** abajo a la derecha y **Ver todo** para volver al cuadro completo. En **Imagen** también podés activar **Llenar** y **Guías**. **Guías** divide la imagen en tercios. **Llenar** recorta los bordes para ocupar la pantalla sin estirar la imagen. **Imagen** permite cambiar el brillo y el contraste, y pasar a escala de grises en la capturadora. Para video de la C5 podés elegir **Original**, **Tinte** o **Noche**, usar contraste automático y reducir ruido. **Tinte** representa el brillo con una paleta artificial. No mide temperatura. **Restablecer vista** deshace los ajustes de imagen, las guías y el recorte. Se conserva la imagen original en fotos y grabaciones.
- **Foto**, **Grabar** e **Imagen** flotan sobre el borde derecho del video en ambas orientaciones. Con poco espacio se muestran los iconos solos. El icono de las cuatro esquinas abre la pantalla completa si el navegador lo admite. La **×** de arriba a la izquierda cierra la entrada actual y permite elegir otra.

### Elegir la fuente

| Lo que tenés | Qué hacer |
| --- | --- |
| ESP32-C5 con C5VRX y la extensión de video por USB | Cerrá cualquier monitor serie. Conectá la placa con un cable de datos, en Chrome de escritorio dejá **Web Serial** en Ajustes y pulsá **Conectar por USB**. Elegí sólo la C5. |
| C5 con Android | Probá **WebUSB** en un navegador que ofrezca la interfaz de datos. Depende del teléfono, el cable, el navegador y el controlador USB. Si el navegador no libera la interfaz, usá la app Android. |
| Receptor con salida de video y capturadora USB UVC | En [Capturadora USB](capturadora.html), pulsá **Mostrar cámaras**, concedé el permiso, elegí la capturadora por nombre y pulsá **Ver video**. Tiene que figurar en la lista de cámaras del sistema. La cámara predeterminada puede encenderse brevemente para obtener la lista. |
| ESP32-C3 sola o el USB del controlador de vuelo | Ninguno entrega al visor el video analógico de 5,8 GHz. La C3 de 2,4 GHz no sustituye a la C5. |
| iPhone | La muestra y los archivos se pueden probar en un navegador compatible. El acceso directo al USB serie de la C5 no está verificado ni se presupone. La opción de capturadora sólo sirve si el navegador ofrece el dispositivo como cámara. |

Al conectar, el visor conserva el canal y la profundidad de píxel de la C5. **Foto** descarga un PNG. **Grabar** guarda un clip local sin audio al pulsar **Parar** o al perder la imagen. El navegador elige WebM o MP4 según soporte. El visor limita cada clip a cinco minutos o aproximadamente 64 MiB. Cerrá la grabación antes de recargar o cerrar la pestaña. Los archivos se guardan sin los botones ni los indicadores de pantalla.

### Si algo falla

- **Sin identificar** tras 12 segundos indica que la placa no envió una firma reconocible de C5VRX. Comprobá el puerto. La entrada de video espera a identificar la C5 antes de escribir. El panel Radio usa consultas de identificación propias.
- **Sin video USB** indica que se reconoció el firmware pero falta la respuesta de la extensión. La versión común de C5VRX con salida de video analógica por sí sola no alcanza.
- **Esperando imagen** indica que no llegaron filas válidas durante 1,5 segundos. El visor oculta la imagen anterior y vuelve a dibujar cuando llegan datos. Si se cortó el cable, volvé a seleccionar el dispositivo.
- Si el archivo local no ofrece USB o cámaras, probá el servidor local o una página HTTPS del mismo origen. El enlace 127.0.0.1 de la Mac sólo funciona desde la Mac.

## English

Use the viewer on a bench. C5 USB video has latency. Compatible receivers can also send color. Do not use it to fly.

Open the portable `index.html` in desktop Chrome. Keep `capturadora.html` beside it. If the browser restricts devices for local files, run `node web/server.mjs` from the source tree and [open the local viewer in English](http://127.0.0.1:8785/?lang=en). The server only serves static files on IPv4 loopback. It never opens USB or receives video. The page and camera use browser APIs and require a secure context.

The viewer opens on the ESP32-C5 screen. Choose **USB capture card** below the main buttons to switch inputs. The sliders button on the start screen and the gear during reception open **Viewer settings** for language, USB transport, colors and video details. Controls are amber by default. A cyan dot indicates incoming live video, and orange identifies simulations and local files. Choose **Colors → Amber** to use amber for the live indicator as well.

### Radio and linking

Choose **Radio** on the start screen or over live video. A video board is optional. Select the board, then its serial port. Use desktop Chrome or Edge for Web Serial, or the native Android app. A sample or file disables hardware radio control.

- [ESP32-C6](http://127.0.0.1:8785/?lang=en&radio=c6) listens to the LiteRadio and AIR65 replies. Keep the LiteRadio on. Facing the sticks, SB is on the left, SC on the right. Close the panel for a compact video overlay. **Disconnect** releases the port.
- [ESP32-C3](http://127.0.0.1:8785/?lang=en&radio=c3) uses the BENCH65 transmitter image and native USB.
- [ESP8266](http://127.0.0.1:8785/?lang=en&radio=esp8266) uses the experimental 4 MiB, 160 MHz bench transmitter and a supported CH340 bridge.

If the board is empty, enter the existing ELRS binding phrase of your equipment and choose **Link**. On the ESP8266 only, hold **FLASH** on the running board while saving, then release it. The viewer preserves existing profiles. The phrase travels over USB and the board stores its model profile in unencrypted flash. The web app does not store the phrase or change your radio or aircraft. A saved profile and live radio replies are reported separately.

**Bench TX.** Remove the propellers, secure the AIR65, turn the LiteRadio off and select a single TX. Confirm the setup and choose **Start disarmed**. The sticks require both USB acknowledgements and matching radio replies. Releasing the sticks centers the axes and lowers throttle. Both browser transmitters stay disarmed. **Stop**, closing the controller, hiding the tab or losing focus ends the test. Follow [Betaflight bench precautions](https://betaflight.com/docs/wiki/guides/current/Safety).

### Language

Open **Viewer settings → Language** and choose **English** or **Español**. The change takes effect immediately while video is running. Both inputs use your selection and keep the original device names.

The first visit defaults to Spanish. The viewer remembers your choice in this browser when local storage is available. Direct links in [English](http://127.0.0.1:8785/?lang=en) and [Spanish](http://127.0.0.1:8785/?lang=es) set the language for that visit. Only the buttons in Settings change your saved preference.

### Find the drone picture

1. Connect the C5 and tap **Find my drone**. The viewer pauses the picture and shows progress while the receiver searches. Wait for video. Signal strength alone cannot identify a transmitter.
2. If the picture looks wrong, **Try next** switches to the next candidate when available. Use **Search again** after the last attempt.
3. **More** opens favorites, six bands and **Last scan**. With a picture, tapping the channel name also works. The C5 can remember a manual channel change across restarts. A UVC capture card uses its external receiver.
4. Tap the signal bars to open **Find my drone** with the optional signal tone. The level runs from 0 to 100. **≈** marks a gain estimate and **—** marks missing data. The tone indicates signal strength. It cannot measure direction or range.

[Open the simulated channel selector](http://127.0.0.1:8785/?lang=en&demo=channels) or use **Try without a board → Channels**. The local example displays two simulated results without opening USB.

### Speed and color

| Control | Effect |
| --- | --- |
| **Fast** | 160 × 120 NTSC or 160 × 144 PAL. Start here for motion. On usbvideo14, signal color needs NTSC, 4-bit output and a stable color burst. |
| **Detail** | 240 × 180 NTSC or 240 × 216 PAL. More pixels in gray, potentially slower. |
| **Settings → More sizes → Max** | 320 × 240 NTSC or 320 × 288 PAL. For reading fine details in gray at a slower refresh rate. |
| **Settings → More sizes → Automatic** | Return size selection to the receiver. A compatible version and a format report enable the size controls. |
| **Image → Signal color** | Display received colors and adjust saturation. Missing chroma falls back to gray. |
| **Image → Smooth** | Reduce line noise and color flicker. Enabled when live reception starts. Toggle to compare. |

Size selection affects the USB session. The receiver confirms each step. **≈ fps** divides newly drawn rows per second by picture height. **Settings → Video details** lists USB input and viewer rates separately. When the same row arrives several times before a redraw, only the last update is drawn. Rows can belong to different fields. The rate measures the data uploaded to the browser canvas.

**Partial** means fewer than half the rows were refreshed in 350 ms. It clears at 65% coverage to prevent flicker. **Paused** signals at least 400 ms without new rows. The viewer retains the last picture until the signal times out at 1.5 s. Warnings are checked every 250 ms and updated on the first redraw when data returns.

**Photo**, **Record** and detection use the original unfiltered grayscale picture from the C5. A capture card retains its own source colors. Stop recording before changing resolution.

Open **Settings → Video details** to check **Rows in 100 ms**. This counts distinct row positions refreshed over USB in the last 100 ms. A reading of 120 / 120 means all rows received data recently, even if the updates belong to different fields. A falling value alongside rising valid row counts indicates stale parts of the picture. The panel samples four times per second while open. Delay before USB reception is outside this measurement.

The display combines separate brightness and color samples. **Smooth** uses neighboring pixels and the time since the last row update to follow moving edges. It preserves black and white overlay text.

When a moving object changes brightness before the next color packet arrives, the viewer fades old color before blending it into nearby pixels and rows. This reduces trails along moving edges. The area can look gray until color returns. If two objects share the same brightness, the old tint can remain until the next sample or the 350 ms timeout. Photos, recording and detection still use the original grayscale image.

Stop recording before tuning or scanning. If an acknowledgement is missing, the viewer requests status and stops stepping if the C5 stays silent. It stops waiting for scan results after 30 seconds. Closing USB does not cancel a scan running on the board.

### Favorites

Open **More** in live view or **Channels** in the example and tap the star to save the confirmed channel shown at the top. Browsing a different band leaves the selection unchanged. Tap the star again on that channel to remove it. Only tapping a channel card tunes the receiver. Swipe the favorites row for more entries.

R7 and F8 remain separate entries even though both use 5880 MHz. You can prepare the list with **Try without a board**. The simulation and the C5 share the list in the same viewer and browser. When storage is blocked, the list lasts until you close or reload the page.

### Object detection

While viewing a picture, choose **Image → Detect objects**. Boxes show the category and model confidence. Raise **Minimum confidence** to filter weaker results. It starts at 50%. Detection works with the C5, a capture card and supported video files.

[Try detection on a grayscale photo](http://127.0.0.1:8785/?demo=objects&lang=en) or select **Try without a board → Image → Try detection on a photo**. This example decodes a reference photo in 4-bit C5 PAL format. The browser runs the model on those pixels without opening a camera or USB port.

Detection runs locally on demand. The viewer samples up to four original frames per second, one at a time. Display palettes, controls and boxes stay out of saved photos and clips. Analysis pauses on signal loss and while the tab is hidden. Closing the source or resetting the display turns it off and releases the model. Noise, motion and poor lighting can cause incorrect results. Use it as a visual aid on the bench.

### Display and capture

Tap the center to hide or show controls and detection boxes, or press Esc to bring them back. The source and bench warning stay visible. With a C5 or the simulation, choose **Fill** at the bottom right, then **Fit** to see the whole picture again. The **Image** menu also includes **Grid** and **Fill**. **Grid** shows thirds. **Fill** crops the edges to fit the screen without stretching. **Image** adjusts brightness, contrast and, on a capture card, grayscale. C5 pictures also support **Original**, **Tint**, **Night**, automatic contrast and noise reduction. **Tint** maps brightness to artificial colors. **Reset display** clears these changes, the grid and the crop. Photos and recordings keep the original picture.

**Photo**, **Record** and **Image** float on the right edge of the picture in both orientations. Compact displays use icons only. The four-corner icon enters fullscreen on supported browsers. Use the **×** at the top left to close the current source before choosing another.

- **Try without a board** plays a synthetic test pattern. **Open .stream** accepts C5VRX raw recordings up to 64 MiB. Raw data is paced for viewing and has no original playback clock. Neither action requests USB access.
- **ESP32-C5** requires the C5VRX USB video extension. Close other applications using the port. Connect a data cable and leave **Web Serial** selected in settings, then choose **Connect via USB** in desktop Chrome. On Android try **WebUSB** if the system makes the CDC data interface available. Device support varies. Do not assume direct serial access on iPhone.
- **USB capture card** uses a separate page. Click **List cameras**, grant camera permission, select your device by name and click **Show video**. The browser may briefly turn on the default camera to obtain the list. The viewer never requests audio. It stops the temporary stream without displaying or recording it.
- **Photo** downloads the native canvas as PNG. **Record** saves silent clips, up to five minutes or approximately 64 MiB per clip. Press **Stop** before closing or reloading. Recording depends on browser support.
- A stale picture is hidden after 1.5 seconds. New frames restore it. After a cable disconnect, select the input again.

## Sources

The monitor shows the [BETAFPV LiteRadio 3 product photo](https://betafpv.com/products/literadio-3-radio-transmitter) for switch orientation. Photo rights remain with BETAFPV.

The [TensorFlow.js COCO-SSD model](https://github.com/tensorflow/tfjs-models/tree/master/coco-ssd) uses [SSDLite MobileNet V2](https://storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/model.json). A dedicated worker runs the WebAssembly backend with a CPU fallback. The portable HTML files each include the worker, model and runtime. After unpacking, neither input needs a model download. Each local server session requests the worker only when detection is enabled.

The example shows [Chelsea the cat](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.chelsea), a CC0 photo by Stefan van der Walt. To regenerate `objects.stream`, run `node web/tests/reference.cjs /path/to/chelsea.png` with the [original image](https://github.com/scikit-image/scikit-image/blob/v0.22.0/skimage/data/chelsea.png). The conversion checks the file digest. See [model and asset notices](NOTICE-model.txt).

The receiver is **[C5VRX by Twotoz and the C5VRX contributors](https://github.com/Twotoz/C5VRX)**. The C5VRX Discord invite is on the [official website](https://twotoz.github.io/C5VRX/). The sample uses [research/sim.py at e8f1469](https://github.com/Twotoz/C5VRX/blob/e8f1469c53659db68589fdc4f10cc14ff97ebf9f/research/sim.py) to create the synthetic RF input. This is an independent viewer.

The [c5vrx-groundstation project by Adam Mikulášek, revision c435eda](https://github.com/Ad4mk0/c5vrx-groundstation/tree/c435eda3d12a765e2ce785acdc9ee0de5af9a1b6) provides the USB firmware extension, `vidcap/vstream.h` row format, `sim/run_sim.py`, the C simulator, and the reference Python reader in `host/c5vrx_usbcam.py`. [MIT license](LICENSE-groundstation.txt). The local JavaScript decoder reads the same format. The included `sample.stream` is synthetic PAL output from the simulator.

Browser interfaces are documented in [Web Serial](https://developer.chrome.com/docs/capabilities/serial/), [WebUSB](https://developer.chrome.com/docs/capabilities/usb) and [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

### Data path

The C5 page filters native Espressif USB Serial/JTAG devices by 303a:1001 and waits for a known C5VRX greeting or valid row. It asks for status with `T`. Only a positive `USBVIDEO off depth=…` response after a status request permits one `V` to start. On an orderly disconnect it requests stop only for a stream that this page started and the receiver confirmed. Opening the viewer leaves the tuning unchanged. It preserves bit depth, firmware and modem control lines. Unplugging a cable or closing a tab may prevent a final stop command.

The [channel table](https://github.com/Twotoz/C5VRX/blob/e8f1469c53659db68589fdc4f10cc14ff97ebf9f/main/rf.c) and [receiver controls](https://github.com/Twotoz/C5VRX/blob/e8f1469c53659db68589fdc4f10cc14ff97ebf9f/main/control.c) define the tuning protocol. After a user requests a scan, the page sends one lowercase `s`. The C5 selects a finalist. The viewer waits for CRC-checked image data for up to two seconds per choice, tries at most three additional frequencies and stops on a picture. The advanced list groups peaks less than 10 MHz apart. Actual trial tuning removes only exact frequency duplicates. Candidate validation includes the channel name, frequency, video confidence and offset. Repeated standard reports and steady scores improve ranking.

On local usbvideo3+ revisions the viewer can send a named channel such as `@R3`. Other receivers use acknowledged `b` and `c` steps. A missing acknowledgement triggers one `T` query. The receiver must advertise usbvideo10+ plus a compatible size report to enable explicit `P` and `p` changes. The page never blindly repeats a relative step, starts the board's test pattern or sends a stream-depth change. Profile controls are unavailable during recording.

The rolling decoder accepts CRC-checked 4- or 8-bit luma and paints changed rows on the next browser animation callback. Each row starts with C5 56 in hex, flags, sequence, then little-endian y, width and height. An optional color row follows a matching 4-bit Y row at width 160 with flags 5 (NTSC) or 7 (PAL). Its 40-byte payload packs Cb in the high nibble and Cr in the low nibble at one sample per four pixels. Both components use (code − 8) / 16. CRC-16/CCITT-FALSE covers flags through payload and is stored low byte first. A color packet never confirms video or increases the picture rate. Interpolation needs a valid Y row and a measured color line within four rows and 350 ms. Change of source, geometry or channel clears that history.

Web Serial prefers a BYOB reader with a 16 KiB buffer. WebUSB keeps up to twelve ordered 1 KiB transfers in flight. C5 video displays at 4:3 and capture retains the source pixel dimensions. UVC video keeps its native aspect ratio.

### Reproduce the checks

From the repository root, use Node 20.20.1 or Node 24. The initial build downloads the locked browser libraries and checks the model graph and all five shards against pinned SHA-256 hashes. The worker lives at `build/visor-model/coco.worker.js`. Keep that file for `node web/server.mjs`. To rebuild offline after installation, set `COCO_CACHE` to a local directory containing the verified graph and shards, or keep the default `build/model-cache`. The portable edition embeds these assets.

```sh
npm ci --prefix web --ignore-scripts
node web/build-model.mjs
node web/portable.mjs
```

For browser tests, install Playwright 1.66.1 with Chromium and WebKit. Run these commands from the repository root.

```sh
node --test web/tests/*.test.mjs
node web/tests/smooth.cjs
node web/tests/continuous.cjs both both 3 fast
for test in browser camera locale favorites objects flight; do
  node "web/tests/$test.cjs"
  PORTABLE=1 node "web/tests/$test.cjs"
done
```

The browser tests run the bundled detector and use synthetic serial, WebUSB and camera devices. They exercise separate and simultaneous video and radio streams, linking, interruption and recovery without a physical camera or board. Passing WebKit tests does not imply support for a physical USB interface in Safari.

For the reference comparison, set `GROUND` and `C5VRX` to the two source checkouts pinned above. Use Python with NumPy, Pillow and SciPy plus a C compiler.

```sh
make -C "$GROUND/sim"
python3 "$GROUND/sim/run_sim.py" --c5vrx "$C5VRX" --std PAL NTSC --fields 14 --cnr 25 --usb-kbps 800 --four-bit --out build/web-tests/output/4
python3 "$GROUND/sim/run_sim.py" --c5vrx "$C5VRX" --std PAL NTSC --fields 14 --cnr 25 --usb-kbps 800 --out build/web-tests/output/8
python3 web/tests/parity.py "$GROUND" build/web-tests/output/4/*.stream build/web-tests/output/8/*.stream
```

On the four test captures, the browser decoder matched every pixel and header checked for 2,546 valid rows and rejected the same six corrupt rows as the reference. Physical reception, cable behavior, real frame rate and latency still need to be measured.

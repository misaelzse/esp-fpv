# ESP-FPV · Waveshare ESP32-C5-LCD-1.47

[English](#english) · [Español](#español) · [Firmware](../video/firmware/lcd/README.md) · [USB](../video/firmware/lcd/USB.md)

## English

These screenshots show the ESP-FPV web viewer in Chrome. The picture comes from a recorded Air75 session. The port, counters and recording names are examples. The [bench measurements](../video/firmware/lcd/USB.md#row-loss--pérdida-de-filas) come from separate tests.

[Connect](#connect) · [Control](#receiver-settings) · [Scan](#scan) · [Video](#video-test) · [Diagnostics](#diagnostics) · [Record](#record) · [Files](#files) · [BOOT](#boot-button) · [LCD menu](#lcd-menu) · [microSD](#card-setup)

### Connect

Start the [local viewer](../web/README.md#english). Open [C5 display](http://127.0.0.1:8785/?display=c5&lang=en) in desktop Chrome, connect the Waveshare with a USB data cable and select **Connect USB**. The channel appears when the receiver is ready.

![Connect USB and select a mode in ESP-FPV](media/lcd147-connect-en.png)

### Receiver settings

Use the arrows or the channel list. Select **4:3** or **Wide** and toggle color, the signal bar or automatic scan. Changes take effect immediately. **Save for next startup** writes the settings to the microSD. The vertical bar shows relative video strength from 0 to 100 after the receiver locks.

![Control with B1 selected, signal bar, receiver options and card controls](media/lcd147-control-en.png)

### Scan

**Scan 48 channels** shows six bands of eight. The white outline tracks the tuner. Dark green marks checked channels and bright green marks possible video. Select a cell or **Hold** to stop the sweep. Wait for **Video locked** before recording.

![Scan in progress with F3 selected and three candidate channels](media/lcd147-scan-en.png)

### Video test

**Video** mirrors the picture on the LCD and in the browser at 224 × 168. With no signal, select **Test picture · 12 s** to check the USB path. This leaves the card untouched.

![Video without a signal, with the test button available](media/lcd147-test-en.png)

With a signal, the browser shows the received picture, its channel and the button for full screen. The test picture appears in the same place.

![Picture of the Air75 and full-screen control](media/lcd147-video-en.png)

### Diagnostics

Expand **Picture diagnostics**. The viewer waits for two readings and summarizes up to ten complete intervals. Missing rows and repaired rows count different stages. **Save report** downloads a JSON file with counters and settings only.

![LCD speed, missing rows, repaired rows, overruns, SPI errors and report export](media/lcd147-diagnostics-en.png)

### Record

With a mounted card and a video lock, press **Record on C5** or tap BOOT. **Stop** closes the AVI file. Wait for **Guardado** on the LCD before unplugging. Recording uses 4:3 without sound or receiver overlays.

![Recording in progress with elapsed time, file name and frame count](media/lcd147-recording-en.png)

### Files

**Files** pauses reception. Use **Refresh** and **Download** to copy completed AVI recordings over USB. The viewer verifies each file. Return to **Control** or tap BOOT to resume. To mount the card as a disk, switch off the board and use a card reader.

![Read-only list of example recordings with download buttons](media/lcd147-files-en.png)

### BOOT button

With USB power alone, use single taps, double taps and holds. Open **Using BOOT without a computer** for the shortcuts. The [button guide](../video/firmware/lcd/README.md#tune-with-boot) covers each screen. The board shows its own screens in English or Spanish.

![BOOT shortcuts for scanning, manual tuning, the menu and recording](media/lcd147-boot-en.png)

#### LCD menu

Double-tap BOOT to open the menu. Tap to advance, hold to select, or double-tap to return. The yellow row shows the current option. The firmware renders these ten screens in order, from left to right.

![The ten settings as drawn by the C5 firmware](media/lcd147-menu-en.png)

| LCD label | Hold BOOT to |
| --- | --- |
| Channel | Enter manual tuning. Tap to step one channel or double-tap to step one band. |
| Scan | Start scanning the 48 channels. |
| View | Switch between 4:3 and wide. |
| Color | Switch between color and grayscale. |
| Automatic scan | Enable or disable automatic scanning. |
| Signal bar | Show or hide the side indicators. |
| Language | Switch the board's own screens between English and Spanish. |
| Save | Save preferences to the microSD. |
| Prepare SD | Open the erase warning. A tap cancels. |
| Back | Return to the receiver. |

### Card setup

**Formatting erases the card.** Back up the contents first. Stop scanning and recording, close the menu, and turn off the video source. **Review card** starts the confirmation process for a compatible card. The example stops before confirmation.

![FAT32 warning and Review card button](media/lcd147-card-en.png)

## Español

Estas capturas muestran el visor web de ESP-FPV en Chrome. La imagen es de una sesión grabada con el Air75. El puerto, los contadores y los nombres de las grabaciones son de ejemplo. Las [mediciones de banco](../video/firmware/lcd/USB.md#row-loss--pérdida-de-filas) se hicieron por separado.

[Conectar](#conectar) · [Control](#ajustes-del-receptor) · [Buscar](#buscar) · [Video](#prueba-de-video) · [Diagnóstico](#diagnóstico) · [Grabar](#grabar) · [Archivos](#archivos) · [BOOT](#botón-boot) · [Menú de la placa](#menú-de-la-placa) · [microSD](#preparar-la-tarjeta)

### Conectar

Iniciá el [visor local](../web/README.md#español). Abrí [Pantalla C5](http://127.0.0.1:8785/?display=c5&lang=es) en Chrome de escritorio, enchufá la Waveshare con un cable USB de datos y elegí **Conectar por USB**. Cuando el receptor esté listo vas a ver el canal.

![Conexión por USB y selección de modo en ESP-FPV](media/lcd147-connect-es.png)

### Ajustes del receptor

Usá las flechas o la lista de canales. Elegí **4:3** o **Ancho** y activá o desactivá el color, la barra de señal y la búsqueda automática. Los cambios se aplican al instante. **Guardar para el arranque** escribe los ajustes en la microSD. Cuando el receptor sincroniza, la barra vertical muestra la intensidad relativa del video de 0 a 100.

![Control con B1, barra de señal, ajustes del receptor y controles de la tarjeta](media/lcd147-control-es.png)

### Buscar

**Buscar en 48 canales** muestra seis bandas de ocho. El borde blanco sigue al sintonizador. El verde oscuro marca los canales revisados y el verde brillante indica posibles señales. Tocá una casilla o **Frenar** para detener el barrido. Esperá a ver **Con video** antes de grabar.

![Búsqueda en F3 con tres posibles señales](media/lcd147-scan-es.png)

### Prueba de video

En **Video** ves la imagen en la pantalla de la C5 y en el navegador a 224 × 168. Si estás sin señal, elegí **Probar imagen · 12 s** para comprobar la conexión USB. La tarjeta queda intacta.

![Modo Video sin señal con el botón para probar la imagen](media/lcd147-test-es.png)

Con señal, el navegador muestra la imagen que recibe la placa, su canal y el botón de pantalla completa. La carta de prueba aparece en el mismo lugar.

![Imagen del Air75 y botón de pantalla completa](media/lcd147-video-es.png)

### Diagnóstico

Abrí **Diagnóstico de imagen**. El visor espera dos lecturas y resume hasta diez intervalos completos. Las filas faltantes y las reconstruidas se cuentan en etapas distintas. **Guardar informe** descarga un JSON que contiene solo contadores y ajustes.

![Velocidad de la pantalla, filas faltantes y reconstruidas, desbordes, errores SPI y descarga del informe](media/lcd147-diagnostics-es.png)

### Grabar

Con la tarjeta montada y el video sincronizado, pulsá **Grabar en la C5** o tocá BOOT. **Parar** cierra el AVI. Esperá a ver **Guardado** en la placa antes de desenchufarla. La grabación usa 4:3, sin audio ni indicadores del receptor.

![Grabación en curso con tiempo, nombre de archivo y cantidad de cuadros](media/lcd147-recording-es.png)

### Archivos

**Archivos** pausa la recepción. Usá **Actualizar** y **Descargar** para copiar por USB los AVI terminados. El visor verifica cada archivo. Para volver, elegí **Control** o tocá BOOT. Para montar la tarjeta como disco, apagá la placa y usá un lector.

![Lista de grabaciones de ejemplo en modo de solo lectura y botones de descarga](media/lcd147-files-es.png)

### Botón BOOT

Con alimentación USB podés usar un toque, dos toques o una pulsación larga. Desplegá **Usar BOOT sin la compu** para ver los atajos. La [guía del botón](../video/firmware/lcd/README.md#sintonizar-con-boot) detalla qué hace en cada pantalla. La placa muestra sus pantallas en español o en inglés.

![Atajos de BOOT para buscar, sintonizar, abrir el menú y grabar](media/lcd147-boot-es.png)

#### Menú de la placa

Tocá BOOT dos veces para abrir el menú. Un toque avanza, una pulsación larga elige y dos toques vuelven al video. La franja amarilla marca la opción actual. Estas son las diez pantallas que dibuja el firmware, en orden de izquierda a derecha.

![Las diez opciones del menú dibujadas por el firmware de la C5](media/lcd147-menu-es.png)

| Opción | Qué hace al mantener BOOT |
| --- | --- |
| Canal | Entra en sintonía manual. Un toque cambia de canal y dos de banda. |
| Buscar | Inicia el barrido de 48 canales. |
| Vista | Cambia entre 4:3 y Ancho. |
| Color | Cambia entre color y escala de grises. |
| Búsqueda auto. | Activa o desactiva la búsqueda automática. |
| Barra de señal | Muestra u oculta los indicadores laterales. |
| Idioma | Cambia las pantallas de la placa entre español e inglés. |
| Guardar | Guarda los ajustes en la microSD. |
| Preparar SD | Abre el aviso de borrado. Un toque cancela. |
| Volver | Vuelve al receptor. |

### Preparar la tarjeta

**Formatear borra toda la tarjeta.** Hacé una copia antes. Frená la búsqueda y la grabación, cerrá el menú y apagá la fuente de video. **Revisar tarjeta** inicia la confirmación para tarjetas compatibles. La captura llega hasta el aviso previo.

![Advertencia de formateo FAT32 y opción Revisar tarjeta](media/lcd147-card-es.png)

## Reproduce the screenshots / Repetir las capturas

With Playwright and Chromium available, run from the repository root. The script opens its own local server and uses the [serial fixture](../web/tests/display-modes.cjs). The default output is `build/lcd147`.

Con Playwright y Chromium instalados, ejecutá el comando desde la raíz del repositorio. El script inicia un servidor local y usa el [puerto de prueba](../web/tests/display-modes.cjs). Guarda las capturas en `build/lcd147` por defecto.

```sh
node web/tests/display-screens.cjs
```

The pictures of the board's own screens use the firmware's [drawing code](../video/firmware/lcd/main/drawing.c). Build them locally with a C11 compiler and ImageMagick. The example values stay on the computer.

Las imágenes de las pantallas de la placa usan el [código de dibujo de la placa](../video/firmware/lcd/main/drawing.c). Podés generarlas con un compilador de C11 e ImageMagick. Los valores de ejemplo quedan en la computadora.

```sh
mkdir -p build/lcd147
d=video/firmware
cc -std=c11 -I"$d/lcd/main" "$d/tests/lcd_gallery.c" "$d/lcd/main/drawing.c" -o build/lcd147/gallery
for view in screens menu; do for lang in en es; do
  build/lcd147/gallery $view $lang | magick ppm:- -strip build/lcd147/lcd147-$view-$lang.png
done; done
```

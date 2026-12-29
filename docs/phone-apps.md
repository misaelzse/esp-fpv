# Android app

esp-fpv for Android: the analog video and the ExpressLRS radio of the boards, connected to the phone over USB.

**Preview** · **Vista previa** · [English](#english) · [Español](#español)

> [!WARNING]
> **USE AT YOUR OWN RISK.** For bench use, without warranty of any kind. **Do not fly with this video or with these controls.** Remove the propellers and secure the drone.
>
> **USALO BAJO TU PROPIO RIESGO.** Para uso en banco, sin garantía de ningún tipo. **No vueles con este video ni con estos mandos.** Sacá las hélices y sujetá el dron.

## English

### Functions

| Board | Function in the app | State | Verified with |
| --- | --- | --- | --- |
| [ESP32-C5](../video/firmware/README.md) | Analog 5.8 GHz video, in color when the board sends it | [Preview](usb-radio.md#status) | Simulated board |
| [ESP32-C6](../radio/c6/README.md) | Sticks and switches of a remote control and telemetry of the drone | Preview | Simulated board |
| [ESP32-C3 or ESP8266](control.md) | Bench control with two sticks on the screen | Preview | Simulated board and drone |

- **Channels:** choose one of 48 or press **Scan** to list the ones with video.
- **Find:** signal meter with an optional tone that rises with the signal of the drone.
- **Photo and Record:** PNG pictures and MP4 video of 640 × 480 in the `esp-fpv` album of the gallery. On Android 8 and 9 they go to the folder of the app.
- **Image:** three palettes, automatic contrast, noise reduction and a view that fills the screen.
- **Watch on another phone:** a page on the local network, opened with a QR code. Up to 10 pictures a second.
- **Several boards at once:** control or radio readings over the video.
- **Try without a board:** simulated video, control and radio.
- English and Spanish, following the language of the phone.

### Install

The phone needs Android 8 or newer with USB host. Use USB data cables, and a powered hub for several boards.

1. [Build](#build-and-test) the app.
2. Run `adb install -r build/esp-fpv-debug.apk`, or copy the file to the phone and open it.

An update installs over the previous version when both have the same signing key. The build creates the key in `android/.android-cache` and keeps it there. `ESP_FPV_ANDROID_USER_HOME` selects another folder with a key. The key does not belong in the repository.

### Use

1. Attach the 5.8 GHz antenna to the ESP32-C5 before it gets power.
2. Connect the boards, at most one of each type, and allow the access to each one.
3. Press **Connect via USB** if the app does not open the board by itself. An ESP8266 always needs this step.

**Video.** Tap the picture to show or hide the controls. **Scan** checks the 48 channels, **Channels** goes to one directly.

**Radio.** The C6 shows its readings and stays available as a badge over the video. For the C3 or the ESP8266 press **Control**, confirm the bench conditions and press **Look for the drone**. With both control boards connected, the app uses one at a time. [Link](usb-radio.md#link) appears for a board without a profile. The limits are in [Bench control](control.md).

**Share.** Open **Watch on another phone** and press **Share video**. The other phone joins the same Wi-Fi or the hotspot of this one and scans the code. Each start creates a new address. Leaving the app ends it.

### Privacy

The app has two permissions, internet and local network, and uses them only to share the video on the local network. It sends the binding phrase only to the board and does not store it.

### Code

Packages in `android/app/src/main/java/org/espdroid/app/`:

| Package | Subject |
| --- | --- |
| `usb`, `boards` | Ports, permissions and identification of each board |
| `stream`, `image` | Rows of the video, picture, palettes, contrast and noise |
| `receiver`, `finder` | Session with the ESP32-C5, channels, scan and signal |
| `monitor` | Session with the ESP32-C6 |
| `control` | Session with the ESP32-C3 or ESP8266 and link profile |
| `capture`, `share` | Photos, recordings and the page for other phones |
| `demo` | Simulated boards |
| `ui` | Screens |

### Build and test

Requires JDK 17, Android SDK Platform 37 and Build Tools 37.0.0.

```sh
./android/build.sh
```

The script runs the unit tests and Android Lint, builds the app, checks its signature and its permissions, and writes `build/esp-fpv-debug.apk`. The tests use simulated boards. `GRADLE_OFFLINE=1` builds without network after the first build. `ANDROID_HOME` selects the SDK.

[USB video format](usb-video.md) · [Radio over USB](usb-radio.md)

---

## Español

### Funciones

| Placa | Función en la app | Estado | Verificado con |
| --- | --- | --- | --- |
| [ESP32-C5](../video/firmware/README.md#español) | Video analógico de 5,8 GHz, en color cuando la placa lo manda | [Vista previa](usb-radio.md#estado) | Placa simulada |
| [ESP32-C6](../radio/c6/README.md#español) | Sticks y llaves de un control remoto y telemetría del dron | Vista previa | Placa simulada |
| [ESP32-C3 o ESP8266](control.md#español) | Mando de banco con dos sticks en la pantalla | Vista previa | Placa y dron simulados |

- **Canales:** elegí uno de los 48 o tocá **Buscar** para listar los que tienen video.
- **Localizar:** medidor de señal con un tono opcional que sube con la señal del dron.
- **Foto y Grabar:** imágenes PNG y video MP4 de 640 × 480 en el álbum `esp-fpv` de la galería. En Android 8 y 9 van a la carpeta de la app.
- **Imagen:** tres paletas, contraste automático, reducción de ruido y una vista que llena la pantalla.
- **Ver en otro teléfono:** una página en la red local, que se abre con un código QR. Hasta 10 imágenes por segundo.
- **Varias placas a la vez:** los mandos o las lecturas de radio sobre el video.
- **Probar sin placa:** video, mando y radio simulados.
- Inglés y español, según el idioma del teléfono.

### Instalar

El teléfono necesita Android 8 o más nuevo con USB host. Usá cables USB de datos, y un hub alimentado para varias placas.

1. [Compilá](#compilar-y-probar) la app.
2. Ejecutá `adb install -r build/esp-fpv-debug.apk`, o copiá el archivo al teléfono y abrilo.

Una actualización se instala sobre la versión anterior cuando las dos tienen la misma clave de firma. La compilación crea la clave en `android/.android-cache` y la conserva ahí. `ESP_FPV_ANDROID_USER_HOME` elige otra carpeta con una clave. La clave no va en el repositorio.

### Usar

1. Poné la antena de 5,8 GHz en la ESP32-C5 antes de darle corriente.
2. Conectá las placas, una de cada tipo como máximo, y permití el acceso a cada una.
3. Tocá **Conectar por USB** si la app no abre la placa sola. Una ESP8266 siempre necesita este paso.

**Video.** Tocá la imagen para mostrar u ocultar los controles. **Buscar** recorre los 48 canales, **Canales** va directo a uno.

**Radio.** La C6 muestra sus lecturas y queda disponible como una etiqueta sobre el video. Para la C3 o la ESP8266 tocá **Manejar**, confirmá las condiciones del banco y tocá **Buscar el dron**. Con las dos placas de mando conectadas, la app usa una por vez. [Enlazar](usb-radio.md#enlazar) aparece en una placa sin perfil. Los límites están en [Mando de banco](control.md#español).

**Compartir.** Abrí **Ver en otro teléfono** y tocá **Compartir video**. El otro teléfono entra en el mismo Wi-Fi o en la zona Wi-Fi de este y escanea el código. Cada inicio crea una dirección nueva. Se corta al salir de la app.

### Privacidad

La app tiene dos permisos, internet y red local, y los usa solo para compartir el video en la red local. Manda la frase de enlace solo a la placa y no la guarda.

### Código

Paquetes en `android/app/src/main/java/org/espdroid/app/`:

| Paquete | Tema |
| --- | --- |
| `usb`, `boards` | Puertos, permisos e identificación de cada placa |
| `stream`, `image` | Filas del video, imagen, paletas, contraste y ruido |
| `receiver`, `finder` | Sesión con la ESP32-C5, canales, búsqueda y señal |
| `monitor` | Sesión con la ESP32-C6 |
| `control` | Sesión con la ESP32-C3 o ESP8266 y perfil de enlace |
| `capture`, `share` | Fotos, grabaciones y la página para otros teléfonos |
| `demo` | Placas simuladas |
| `ui` | Pantallas |

### Compilar y probar

Requiere JDK 17, Android SDK Platform 37 y Build Tools 37.0.0.

```sh
./android/build.sh
```

El script ejecuta las pruebas unitarias y Android Lint, compila la app, comprueba su firma y sus permisos, y escribe `build/esp-fpv-debug.apk`. Las pruebas usan placas simuladas. `GRADLE_OFFLINE=1` compila sin red después de la primera vez. `ANDROID_HOME` elige el SDK.

[Formato del video por USB](usb-video.md#español) · [Radio por USB](usb-radio.md#español)

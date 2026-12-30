# esp-fpv for iPhone

[English](#english) · [Español](#español)

<sub>For the bench, propellers off, at your own risk. [Notice](../README.md#safety-and-liability) · Para banco, sin hélices y bajo tu propio riesgo. [Aviso](../README.md#seguridad-y-responsabilidad)</sub>

## English

Shows the video of the ESP32-C5 on an iPhone. iOS gives apps no access to the board by cable, so a computer reads the board and shares the picture on the local network with [`tools/share`](../tools/share/README.md), as [Shared pictures](../docs/shared-pictures.md) defines. The app only watches: it has no sticks and sends no commands.

### Use

1. Put the iPhone and the computer on the same Wi-Fi, or the computer on the hotspot of the iPhone. Connect the board to the computer and [start sharing there](../tools/share/README.md#use).
2. Tap **Scan the code**. Or tap **Look on this network**, choose the name, and type the six characters at the end of the address.
3. Turn the phone sideways for a larger picture. **More** has Color and Fill the screen, and in the demo also Fast and Detail.

**Watch a demo** shows the app with a made-up picture and no hardware.

| On the screen | Meaning |
| --- | --- |
| `R1 5658 MHz` | Channel and frequency |
| Bars and `72` | Signal from 0 to 100, as the source reports it |
| `35 fps` | Rows that arrive at the iPhone in a second, divided by the rows of a picture. A missing row keeps what it showed before |
| The picture has stopped | No new row for 0.3 s |
| A cover with a text | No new row for 1 s, or a key that does not work. The old picture is hidden and the text says why |

The screen stays on while there is a picture. The connection closes when the app is hidden. Addresses and keys are not kept.

### Status

**Working:** seen on real hardware. **Experimental:** runs on real hardware, for limited use. **Preview:** built and tested with a simulated board only.

| Part | Status | Verified with |
| --- | --- | --- |
| Rows, damaged rows, color, reconnecting, end of sharing | Preview | Simulated board, example sessions in `Fixtures` |
| Lookup by name | Preview | Simulated board |
| Screens and demo, both languages | Preview | The screens of the app on a Mac, in the sizes of iPhones from 320 to 440 points |
| Video from a computer with [`tools/share`](../tools/share/README.md) | Preview | Test picture of the board, app parts and source on one Mac |
| QR code with the camera | In development | |
| Video from the Android app or an ESP32-S3 | In development | |

| Value | |
| --- | --- |
| System | iOS 16 or later |
| Picture sizes | Every size of the receiver, with color. Up to 1024x625 |
| Processor time for one picture | 43 µs to read the rows, 21 µs for the color, 20 µs to hand over a drawing |
| Processor time with a connection, 34.7 pictures/s | 48 to 63 ms a second |
| Delay from antenna to screen | Not specified |

Processor times: Apple M1 Pro with macOS, optimized build, test picture of the board at 160x120 with made-up color, 60 drawings/s. The times for one picture are the best of 25 runs.

### Build

A Mac with Xcode 27. The project uses only the frameworks of Apple.

| Goal | Command, in this folder |
| --- | --- |
| Open in Xcode | `open EspFpv.xcodeproj` |
| Every test, with a simulator that is created and removed again | `./test.sh` |
| Tests without a simulator | `./test.sh quick` |

`IPHONE` sets the model of the simulator and `BUILD_DIR` the folder for the results.

### Install on an iPhone

A free Apple account is enough. iOS opens an app signed with one for 7 days; after that, install it again.

1. Add your account in the settings of Xcode. Choose it once under **Signing & Capabilities** of the target `EspFpv`, copy the value of `DEVELOPMENT_TEAM` that Xcode writes into `project.pbxproj`, and undo that change.
2. Create `Signing.xcconfig` in this folder with that value and a name of your own for the app. Git ignores this file, so your account stays out of the project.

   ```
   DEVELOPMENT_TEAM = ABCDE12345
   PRODUCT_BUNDLE_IDENTIFIER = com.example.esp-fpv
   ```

3. Connect the iPhone, trust the computer, and turn on **Settings > Privacy & Security > Developer Mode** on the phone.
4. Choose the iPhone in Xcode and press **Run**. If the phone refuses to open the app, allow your account in **Settings > General > VPN & Device Management**.
5. Allow the camera for the code and the local network for the picture when the app asks.

### Parts

| Folder | Subject |
| --- | --- |
| `App/Stream` | Finds the rows in the messages, keeps the newest of each row, and decides whether the picture is live |
| `App/Network` | Address and key, connection, new attempts, lookup by name |
| `App/Drawing` | Copies new rows into a texture. The graphics chip adds the color |
| `App/Screens`, `App/Resources` | What a person sees, and its texts in two languages |
| `App/Demo` | The made-up picture, sent as packets of the board |
| `Config` | Settings of the Xcode project |
| `Package.swift`, `Tests` | The parts without a screen as a Swift package, and their tests |
| `ScreenTests`, `TestSupport` | Tests of the screens, and a small source that only the same computer can reach |
| `Fixtures` | Example sessions for every reader |

- The app draws one pixel for each pixel of the board, and the system enlarges the result.
- It draws at most once for each refresh of the screen, up to 60 times a second, and not at all while no rows come.
- The phone compiles the shader when a picture is opened, so Xcode needs no extra Metal tools.

## Español

Muestra el video de la ESP32-C5 en un iPhone. iOS no les da a las apps acceso a la placa por cable. Por eso una computadora lee la placa y comparte la imagen en la red local con [`tools/share`](../tools/share/README.md), como define [Shared pictures](../docs/shared-pictures.md#español). La app solo mira: no tiene sticks ni envía órdenes.

### Uso

1. Conectá el iPhone y la computadora al mismo Wi-Fi, o la computadora a la zona Wi-Fi del iPhone. Conectá la placa a la computadora y [empezá a compartir ahí](../tools/share/README.md#uso).
2. Tocá **Escanear el código**. O tocá **Buscar en esta red**, elegí el nombre y escribí los seis caracteres del final de la dirección.
3. Girá el teléfono para ver la imagen más grande. **Más** tiene Color y Llenar la pantalla, y en la demostración también Rápido y Detalle.

**Ver una demostración** muestra la app con una imagen inventada y sin ningún equipo.

| En la pantalla | Significado |
| --- | --- |
| `R1 5658 MHz` | Canal y frecuencia |
| Barras y `72` | Señal de 0 a 100, como la informa la fuente |
| `35 fps` | Filas que llegan al iPhone en un segundo, divididas por las filas de una imagen. Una fila que falta conserva lo que mostraba |
| La imagen se detuvo | Ninguna fila nueva en 0,3 s |
| Una tapa con un texto | Ninguna fila nueva en 1 s, o una clave que no sirve. La imagen vieja se oculta y el texto dice por qué |

La pantalla queda encendida mientras hay imagen. La conexión se cierra cuando la app queda oculta. No se guardan direcciones ni claves.

### Estado

**Funciona:** visto con equipos reales. **Experimental:** anda con equipos reales, para uso limitado. **Vista previa:** compilado y probado solo con una placa simulada.

| Parte | Estado | Verificado con |
| --- | --- | --- |
| Filas, filas dañadas, color, reconexión, fin de compartir | Vista previa | Placa simulada, sesiones de ejemplo en `Fixtures` |
| Búsqueda por nombre | Vista previa | Placa simulada |
| Pantallas y demostración, en los dos idiomas | Vista previa | Las pantallas de la app en una Mac, con los tamaños de iPhones de 320 a 440 puntos |
| Video desde una computadora con [`tools/share`](../tools/share/README.md) | Vista previa | Imagen de prueba de la placa, partes de la app y fuente en una misma Mac |
| Código QR con la cámara | En desarrollo | |
| Video desde la app de Android o un ESP32-S3 | En desarrollo | |

| Valor | |
| --- | --- |
| Sistema | iOS 16 o posterior |
| Tamaños de imagen | Todos los tamaños del receptor, con color. Hasta 1024x625 |
| Tiempo de procesador por imagen | 43 µs para leer las filas, 21 µs para el color, 20 µs para entregar un dibujo |
| Tiempo de procesador con una conexión, 34,7 imágenes/s | 48 a 63 ms por segundo |
| Retardo de la antena a la pantalla | Sin especificar |

Tiempos de procesador: Apple M1 Pro con macOS, compilación optimizada, imagen de prueba de la placa de 160x120 con color inventado, 60 dibujos/s. Los tiempos por imagen son el mejor de 25 pasadas.

### Compilar

Una Mac con Xcode 27. El proyecto usa solo los frameworks de Apple.

| Objetivo | Comando, en esta carpeta |
| --- | --- |
| Abrir en Xcode | `open EspFpv.xcodeproj` |
| Todas las pruebas, con un simulador que se crea y se borra | `./test.sh` |
| Pruebas sin simulador | `./test.sh quick` |

`IPHONE` elige el modelo del simulador y `BUILD_DIR` la carpeta de los resultados.

### Instalar en un iPhone

Alcanza con una cuenta gratuita de Apple. iOS abre durante 7 días una app firmada con ella; después hay que instalarla de nuevo.

1. Agregá tu cuenta en los ajustes de Xcode. Elegila una vez en **Signing & Capabilities** del target `EspFpv`, copiá el valor de `DEVELOPMENT_TEAM` que Xcode escribe en `project.pbxproj` y deshacé ese cambio.
2. Creá `Signing.xcconfig` en esta carpeta con ese valor y un nombre propio para la app. Git ignora este archivo, así tu cuenta queda fuera del proyecto.

   ```
   DEVELOPMENT_TEAM = ABCDE12345
   PRODUCT_BUNDLE_IDENTIFIER = com.example.esp-fpv
   ```

3. Conectá el iPhone, confiá en la computadora y activá **Ajustes > Privacidad y seguridad > Modo de desarrollador** en el teléfono.
4. Elegí el iPhone en Xcode y tocá **Run**. Si el teléfono no quiere abrir la app, permití tu cuenta en **Ajustes > General > VPN y gestión de dispositivos**.
5. Permití la cámara para el código y la red local para la imagen cuando la app lo pida.

### Partes

| Carpeta | Tema |
| --- | --- |
| `App/Stream` | Encuentra las filas en los mensajes, guarda la más nueva de cada una y decide si la imagen es actual |
| `App/Network` | Dirección y clave, conexión, nuevos intentos, búsqueda por nombre |
| `App/Drawing` | Copia las filas nuevas a una textura. El chip gráfico agrega el color |
| `App/Screens`, `App/Resources` | Lo que ve una persona, y sus textos en dos idiomas |
| `App/Demo` | La imagen inventada, enviada como paquetes de la placa |
| `Config` | Ajustes del proyecto de Xcode |
| `Package.swift`, `Tests` | Las partes sin pantalla como paquete de Swift, y sus pruebas |
| `ScreenTests`, `TestSupport` | Pruebas de las pantallas, y una fuente pequeña que solo alcanza la misma computadora |
| `Fixtures` | Sesiones de ejemplo para todos los lectores |

- La app dibuja un punto por cada punto de la placa, y el sistema agranda el resultado.
- Dibuja como máximo una vez por refresco de la pantalla, hasta 60 veces por segundo, y nada mientras no llegan filas.
- El teléfono compila el shader al abrir una imagen, así Xcode no necesita las herramientas extra de Metal.

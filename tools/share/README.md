# Watch on your phone

[English](#english) · [Español](#español)

<sub>For the bench, propellers off, at your own risk. [Notice](../../README.md#safety-and-liability) · Para banco, sin hélices y bajo tu propio riesgo. [Aviso](../../README.md#seguridad-y-responsabilidad)</sub>

## English

The computer reads the C5 by USB cable and shows the video on the phones of the same Wi-Fi. On an iPhone, Safari is enough; the [iPhone app](../../ios/README.md) reads the same code. It uses no internet and no account.

### Use

1. Connect the C5 to the computer with a data cable. Close the viewer or any other program that uses it.
2. In the folder `esp-fpv` run `python3 tools/share/share.py`. On Windows: `py tools\share\share.py`.
3. Scan the code on the page that opens with the camera of the phone. **Find my drone** goes through the channels.

**Stop sharing** or Ctrl+C switches the video of the board off and closes everything. The next start has a new code.

Without a Wi-Fi network nearby, connect the computer to the hotspot of the phone. Safari cannot keep the iPhone awake: for longer viewing change *Settings > Display & Brightness > Auto-Lock*.

### If something is missing

| | |
| --- | --- |
| Python | 3.9 or newer, nothing else. A Mac offers to install it with the first `python3` |
| More than one board | The program lists the ports. Start it again with `--port` and the one of the receiver |
| Linux refuses the port | `sudo usermod -aG dialout $USER`, then log in again |
| The page does not open on the phone | Allow incoming connections for Python if the computer asks. If the computer has several networks, name the right one: `--address 192.168.1.23` |
| "That code no longer works" on the phone | Sharing was started again. Scan the code that is shown now |
| No board at hand | `--file ios/Fixtures/board-fast.stream` plays the test picture of the board |
| A different channel | Choose it in the viewer first. The board keeps it |

On a Mac the program keeps the computer awake while it shares.

### Status

**Working:** seen on real hardware. **Experimental:** runs on real hardware, for limited use. **Preview:** built and tested with a simulated board only.

| Part | Status | Verified with |
| --- | --- | --- |
| Rows, color, four viewers, search, cable pulled and put back | Preview | Simulated board, macOS and Linux |
| Page for phones | Preview | Test picture of the board, WebKit and Chromium with the size of a phone |
| iPhone app | Preview | Test picture of the board, the screens of the app on a Mac |
| Name for the iPhone app: on a Mac, and on Linux with `avahi-utils` | Preview | macOS, one computer |
| Windows | In development | |

| Measured | Viewers | Rows that arrive | Delay, middle | 95 % | Longest | One processor core | Memory |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | 0 | | | | | 4-6 % | 26 MB |
| | 1 | 100 % | 5-6 ms | 9-10 ms | 14-18 ms | 11-17 % | 26 MB |
| | 2 | 99.9-100 % | 6 ms | 9-10 ms | 26-34 ms | 12-18 % | 26 MB |
| | 4 | 100 % | 7 ms | 11 ms | 20-24 ms | 21 % | 26-27 MB |

Conditions: simulated board, 35 pictures/s of 160x120 with color; board, program and viewers on one Linux PC with 24 threads and a load of about 60; Python 3.12; three runs of 15 s for each line. The delay counts from the moment the port has a row until a viewer has it, without cable, Wi-Fi and phone. The delay from antenna to screen is not specified. `python3 tests/measure.py` measures again.

A computer without free processor time loses pictures: on a Mac with 8 cores and a load above 70, 9 to 31 of 35 pictures/s arrived. Close heavy programs before sharing.

### How it works

The program follows [Shared pictures](../../docs/shared-pictures.md): the packets of the board go to the phones unchanged, only the newest one of each row, to at most four viewers.

- **The board stays as it is.** On Mac and Linux the program leaves the lines DTR and RTS alone, on Windows it keeps both low. It sends no key before the board has shown that it is a video receiver.
- **The address has a key** that is new at each start. It is shown only on the page with the code, which answers this computer alone. The stream is not encrypted.
- **Cable out:** the phones cover the picture at once and say so. If the same board is not back after 60 s, the sharing ends.
- **Wi-Fi gone:** the phones cover the picture after 1 s and connect again by themselves.

| Folder | Subject |
| --- | --- |
| `share.py` | The command |
| `source/` | The board, the rows, the server |
| `page/` | The page for the phones: a worker reads the rows, WebGL draws them |
| `panel/` | The page with the code |
| `refusal/` | The page for a code that no longer works |
| `languages/` | Every text that a person reads |
| `tests/` | `python3 test.py` runs all of them, without a board and on this computer alone. The browser part needs Node and Playwright; `PLAYWRIGHT` names a folder that has it |

The program of the board is in [video/firmware](../../video/firmware/README.md). It is based on [C5VRX](https://github.com/Twotoz/C5VRX).

## Español

La computadora lee la C5 por el cable USB y muestra el video en los teléfonos del mismo Wi-Fi. En un iPhone alcanza con Safari; la [app para iPhone](../../ios/README.md) lee el mismo código. No usa internet ni cuentas.

### Uso

1. Conectá la C5 a la computadora con un cable de datos. Cerrá el visor u otro programa que la use.
2. En la carpeta `esp-fpv` ejecutá `python3 tools/share/share.py`. En Windows: `py tools\share\share.py`.
3. Escaneá con la cámara del teléfono el código de la página que se abre. **Buscar mi dron** recorre los canales.

**Dejar de compartir** o Ctrl+C apagan el video de la placa y cierran todo. El próximo inicio tiene un código nuevo.

Sin un Wi-Fi cerca, conectá la computadora a la zona Wi-Fi del teléfono. Safari no puede mantener encendido el iPhone: para mirar más tiempo, cambiá *Ajustes > Pantalla y brillo > Bloqueo automático*.

### Si falta algo

| | |
| --- | --- |
| Python | 3.9 o posterior, nada más. Una Mac ofrece instalarlo con el primer `python3` |
| Más de una placa | El programa muestra los puertos. Volvé a iniciarlo con `--port` y el del receptor |
| Linux no permite usar el puerto | `sudo usermod -aG dialout $USER`, y volvé a iniciar la sesión |
| La página no se abre en el teléfono | Permití las conexiones entrantes de Python si la computadora lo pregunta. Si la computadora tiene varias redes, indicá la correcta: `--address 192.168.1.23` |
| «Ese código ya no sirve» en el teléfono | Se empezó a compartir de nuevo. Escaneá el código que se muestra ahora |
| Sin placa a mano | `--file ios/Fixtures/board-fast.stream` reproduce la imagen de prueba de la placa |
| Otro canal | Elegilo antes en el visor. La placa lo recuerda |

En una Mac, el programa mantiene encendida la computadora mientras comparte.

### Estado

**Funciona:** visto con equipos reales. **Experimental:** anda con equipos reales, para uso limitado. **Vista previa:** compilado y probado solo con una placa simulada.

| Parte | Estado | Verificado con |
| --- | --- | --- |
| Filas, color, cuatro teléfonos, búsqueda, cable sacado y vuelto a poner | Vista previa | Placa simulada, macOS y Linux |
| Página para teléfonos | Vista previa | Imagen de prueba de la placa, WebKit y Chromium con el tamaño de un teléfono |
| App para iPhone | Vista previa | Imagen de prueba de la placa, las pantallas de la app en una Mac |
| Nombre para la app del iPhone: en una Mac, y en Linux con `avahi-utils` | Vista previa | macOS, una sola computadora |
| Windows | En desarrollo | |

| Medido | Teléfonos | Filas que llegan | Retardo, medio | 95 % | Máximo | Un núcleo del procesador | Memoria |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | 0 | | | | | 4-6 % | 26 MB |
| | 1 | 100 % | 5-6 ms | 9-10 ms | 14-18 ms | 11-17 % | 26 MB |
| | 2 | 99,9-100 % | 6 ms | 9-10 ms | 26-34 ms | 12-18 % | 26 MB |
| | 4 | 100 % | 7 ms | 11 ms | 20-24 ms | 21 % | 26-27 MB |

Condiciones: placa simulada, 35 imágenes/s de 160x120 con color; placa, programa y lectores en una PC con Linux, 24 hilos y una carga de unos 60; Python 3.12; tres pasadas de 15 s por línea. El retardo cuenta desde que el puerto tiene una fila hasta que un lector la tiene, sin cable, Wi-Fi ni teléfono. El retardo de la antena a la pantalla está sin especificar. `python3 tests/measure.py` mide de nuevo.

Una computadora sin tiempo libre de procesador pierde imágenes: en una Mac con 8 núcleos y una carga mayor que 70 llegaron de 9 a 31 de 35 imágenes/s. Cerrá los programas pesados antes de compartir.

### Cómo funciona

El programa sigue [Shared pictures](../../docs/shared-pictures.md#español): los paquetes de la placa van sin cambios a los teléfonos, solo el más nuevo de cada fila, a cuatro teléfonos como máximo.

- **La placa queda como está.** En Mac y Linux el programa no toca las líneas DTR y RTS, en Windows mantiene las dos en bajo. No envía ninguna tecla antes de que la placa muestre que es un receptor de video.
- **La dirección tiene una clave** nueva en cada inicio. Se muestra solo en la página del código, que le responde únicamente a esta computadora. El video no va cifrado.
- **Sin cable:** los teléfonos tapan la imagen enseguida y lo dicen. Si la misma placa no vuelve en 60 s, se deja de compartir.
- **Sin Wi-Fi:** los teléfonos tapan la imagen después de 1 s y se conectan de nuevo solos.

| Carpeta | Tema |
| --- | --- |
| `share.py` | El comando |
| `source/` | La placa, las filas, el servidor |
| `page/` | La página para los teléfonos: un worker lee las filas y WebGL las dibuja |
| `panel/` | La página con el código |
| `refusal/` | La página para un código que ya no sirve |
| `languages/` | Todos los textos que lee una persona |
| `tests/` | `python3 test.py` corre todas las pruebas, sin placa y solo en esta computadora. La parte del navegador necesita Node y Playwright; `PLAYWRIGHT` indica una carpeta que lo tenga |

El programa de la placa está en [video/firmware](../../video/firmware/README.md#español). Se basa en [C5VRX](https://github.com/Twotoz/C5VRX).

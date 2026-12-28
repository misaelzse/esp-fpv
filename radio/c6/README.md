# Monitor de radio para ESP32-C6

[English](README.en.md) · [Abrir en macOS](../../web/Abrir.command) · [Monitor local](http://127.0.0.1:8785/?radio=c6)

La LiteRadio transmite al AIR65. La C6 escucha los canales y los turnos de respuesta del receptor del dron. La computadora se comunica por USB únicamente con la C6. El programa no manda órdenes de vuelo, no genera PWM y no se conecta al USB del AIR65.

```text
LiteRadio 3 ────── canales ELRS ──────▶ AIR65
            ◀──── telemetría ─────────
                       │
                 escucha en 2,4 GHz
                       │
                   ESP32-C6 ── USB ──▶ navegador
```

## Probar la placa preparada

1. Conectá la C6 por USB de datos. En Mac abrí **web/Abrir.command** y elegí **Radio → ESP32-C6**. Otra opción es ejecutar `node ../../web/server.mjs --open --radio` desde esta carpeta. El sitio se sirve solo en la computadora local.
2. En Chrome o Edge de escritorio pulsá **Conectar ESP32-C6** y elegí el puerto de la placa. La página comprueba la identidad del firmware y la presencia de un perfil. Cerrá otros monitores que usen ese puerto. Si falta el perfil, ingresá la frase ELRS de tu equipo y tocá **Enlazar**. El perfil se comprueba por USB antes de iniciar la escucha.
3. Con el dron apagado, encendé la LiteRadio sin cable. Con el gas al mínimo y el armado apagado, mové el stick derecho y las llaves de tres posiciones. Mirando los sticks, SB es la izquierda (AUX2) y SC la derecha (AUX3). Las llaves aparecen al sincronizar el contador de paquetes.
4. Para comprobar el retorno, dejá la radio encendida, los sticks centrados salvo el gas al mínimo y el armado apagado. Prepará el AIR65 **sin hélices ni batería**, con la antena de video instalada y ventilación. Alimentalo por USB durante una prueba corta, de unos 20 segundos. El cable puede ir a un cargador. Desconectalo al terminar y seguí las [precauciones de Betaflight](https://betaflight.com/docs/wiki/guides/current/Safety).
5. Observá **Respuestas** y **CRSF**. Desconectá el AIR65 y confirmá que las respuestas dejan de subir mientras el mando sigue activo. Pulsá **Desconectar** para soltar el puerto. Cada sesión termina automáticamente a los 10 minutos.

### Qué significa cada dato

| Indicador | Qué comprueba |
|---|---|
| C6 por USB | El firmware respondió por el puerto elegido. |
| Mando · Recibiendo | Llegaron canales recientes del perfil ELRS configurado. Los valores son en microsegundos. |
| Telemetría ELRS | Es la proporción anunciada por la radio. Con 250 Hz y 1:64 hay un turno de respuesta cada 256 ms. El turno puede quedar vacío. |
| Respuestas | Paquetes de retorno en el turno previsto con tipo y CRC válidos. Un preámbulo aislado no cuenta. |
| Calidad de enlace | Valor informado por el receptor del dron. Es distinto de la cantidad de capturas de la C6. |
| CRSF | Tramas completas de telemetría con su segunda suma de comprobación válida. |
| Modo y voltaje | Solo se muestran datos recibidos y vigentes. Un guion significa dato ausente. Cero voltios es una lectura posible con alimentación USB. |

La gráfica muestra ocho segundos de lecturas del mando y actividad de retorno. La C6 muestrea parte de los paquetes. El monitor descarta los valores vencidos cuando se pierde señal. Al cerrar el puerto se reinician los contadores de pantalla. El navegador no conserva la frase ni los datos de radio.

## Alcance y pruebas

Esta versión es para **ESP32-C6 con USB nativo y 4 MiB**, ExpressLRS 3.x LoRa a 250 Hz en 2,4 GHz. La placa usa el perfil del modelo ya vinculado. No sustituye al transmisor. Para otra placa hace falta configurar el mismo perfil mediante el puerto de la C6. La vinculación se guarda en NVS sin cifrado. La web consulta solo si está presente. **Enlazar** aparece cuando falta y no revela el identificador guardado. Consultá la [guía de vinculación](https://www.expresslrs.org/quick-start/binding/) y la [tabla de telemetría](https://www.expresslrs.org/info/telem-bandwidth/) de ExpressLRS.

- **Mediciones anteriores a la integración.** En una ESP32-C6FH4 rev. 0.2 pasaron 128 de 128 capturas del diagnóstico final. En 26 segundos se validaron 1.627 lecturas de canales, con una mediana de 12 ms entre lecturas. En una segunda prueba de 15 segundos, la misma lógica JavaScript de la web procesó 1.076 lecturas de la C6 por un adaptador serie de terminal. El primer dato llegó a los 949 ms y ambas llaves a los 2.070 ms. La radio permaneció en reposo durante esas muestras.
- **Pendiente en placa real.** Falta observar el recorrido de las llaves y el retorno con el AIR65 encendido. Las mediciones anteriores con C3 se documentan aparte.
- **Simulación.** Once escenarios incluyen parada, otro perfil, CRC erróneo, radio sin dron y siete ensayos de ida y vuelta con pérdidas temporales de señal. El navegador se probó en Chromium y WebKit con un puerto simulado, en español e inglés.
- **Límite físico.** El programa utiliza la recepción del chip. La calibración interna del fabricante al iniciar el periférico puede utilizar brevemente su transmisor. No se midió esa emisión. La C6 no recibe video analógico de 5,8 GHz.

[Compilación, distribución de memoria y pruebas](README.en.md#build-and-check) · [Foto de la LiteRadio 3 de BETAFPV](https://betafpv.com/products/literadio-3-radio-transmitter)

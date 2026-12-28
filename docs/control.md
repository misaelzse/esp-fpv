# Bench control in esp-fpv

The C3 and the ESP8266 implement the same BENCH65 USB exchange. Choose one TX for a session. The C6 is an independent monitor. See the [setup, linking and validation guide](usb-radio.md). This page describes the original native C3 limits. Both transmitters on the web and the ESP8266 on Android stay disarmed.

| USB device | Function |
| --- | --- |
| ESP32-C5 | Video |
| ESP32-C3, BENCH65 firmware | Native bench control with an attitude view when video is absent |
| ESP8266, CH340 | Experimental bench control with no arm action |
| ESP32-C6 | LiteRadio sticks, switches and AIR65 telemetry |
| Video and a radio through a powered USB hub | Video with a **Control** or monitor overlay |

## Connecting

The app checks the firmware before offering a profile. A native Espressif USB device gets the C5 status question `T`. On a command refusal the Android app tests `CONTROLS?` for the C3 and then `ID?` for the C6. A CH340 gets only the ESP8266 identity query before recognition. On the web, choose the radio role explicitly.

With empty storage choose **Link** and enter your existing ELRS phrase. The app checks for an existing profile again before saving. Hold FLASH only for an ESP8266, on an already running board. The app never reads the stored identifier. A saved profile does not prove reception.

## Native C3 bench

### Before each session

The person confirms that the propellers are off, that the drone is held in place and that its own radio is turned off. Nothing is transmitted before that.

## Limits

The board applies these by itself, whatever the phone sends:

| Limit | Value |
| --- | --- |
| Roll, pitch and yaw | 1300 to 1700 µs |
| Throttle | 1000 to 1193 µs |
| Time armed | 2 seconds per press |
| Press before arming | 0.7 seconds, with the sticks at rest |
| Silence from the phone that ends the session | 0.28 seconds |

It also asks for a live link of 60 % or better, Angle mode, a drone that reports itself ready, and the voltage of a single cell. The app checks the same before it asks, because the board ends the session at the first command it does not accept.

## When it stops

- The person presses **Stop**, leaves the app, or another window takes the touches.
- The main thread of the app does not respond for 0.25 seconds.
- The link with the drone is lost, or the drone reports failsafe.
- The drone reports that it is armed without having been asked, or stays armed 1.6 seconds after the release.
- An answer of the board is late or does not match the command.
- Somebody presses the BOOT button of the board.

The board stops transmitting in every case. The drone then behaves as with any radio that is turned off, so its failsafe has to be set up.

## The lines

One command waits for its answer before the next one, about 16 times per second.

```
phone  BENCH65
board  BENCH65 READY 2
phone  B2 00001 1500 1500 1500 1000 0 0      number, roll, pitch, yaw, throttle, horizon, arm
board  BA2 1 0 0 0 link 0                    number, link, holding, arming, what is missing, ms held
phone  STOP
board  BEND 960 12 0 60 51
```

Between them the board sends what the drone reports: `BL` link, `BR` any answer, `BF` mode and arming, `BS` reasons not to arm, `BB` and `BV` battery, `BI` attitude. Each value expires in the app, so an old one never looks current.

## What was checked

The session was run against the rules of the real firmware, `bench_protocol.h`, compiled for a computer, with a simulated drone and random touches. **It has not been tried with a board, a phone or a drone.**

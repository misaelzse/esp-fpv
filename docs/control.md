# Controlling a drone from the phone

An ESP32-C3 without any radio chip transmits the ExpressLRS commands, and the phone tells it what to send over USB. **This is for tests on the bench, not for flying.**

| Boards connected | What the app offers |
| --- | --- |
| ESP32-C5 | Video |
| ESP32-C3 with the bench firmware | Control, with the attitude of the drone in the middle |
| Both, through a USB hub | Video, with a **Control** button that puts the sticks over it |

The phone may not have enough power for two boards. Use a hub with its own supply in that case.

## The board

It needs the bench application of the ESP32-C3 reader, `esp32c3-bench-app.bin`, and has to be paired with the drone first. The app never pairs and never reads the key.

All these boards look the same over USB, so the app asks each one what it is. It sends the letter `T` between two line ends. C5VRX answers with its status, and the bench firmware with `ERR command`. Only then does the app ask that board `CONTROLS?`, which the bench firmware answers with `CONTROLS 1`. An ESP32-C3 that is following a radio by itself stops doing so when it gets the question.

## Before each session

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

# Video from an ESP32-C5 to a phone

For current setup see [the unified app](../README.md), [the program of the C5](../video/firmware/README.md), [the browser viewer](../web/README.md) and [USB radio](usb-radio.md). This document holds the packet format and the research behind the phone apps.

## The USB port of each chip

Taken from the chip definitions in ESP-IDF (`components/soc/<chip>/include/soc/soc_caps.h`).

| Chip | 5 GHz radio | USB serial port | Can be any USB device |
| --- | --- | --- | --- |
| ESP32-C5 | Yes | Yes | No |
| ESP32-C3 | No | Yes | No |
| ESP32-S3 | No | Yes | Yes, full speed |
| ESP32-P4 | No radio | Yes | Yes, high speed |

The serial port appears as `303a:1001`, the same as on the ESP32-C3. The Android code of the reference app already opens it.

## How many pictures per second

The [program of the C5](../video/firmware/README.md) sends one packet per row: a 10-byte header, the pixels and a 2-byte checksum. With 4 bits per pixel a 160 x 120 picture takes 11,040 bytes and a 320 x 240 one 41,280, or 79,680 with 8 bits.

Measured on one XIAO ESP32-C5 and a Mac, as rows per second divided by the height of the picture: 47 at 160 x 120 and 17 at 320 x 240 with the test picture of the board, 29 to 34 at 160 x 120 with a drone. Few of these pictures are complete. The conditions are in [sizes and measurements](../video/firmware/README.md#sizes-and-measurements).

It is **not for flying**: rows are missing, and the delay has not been measured.

## Packet format

Little endian, defined in [vstream.h](../video/firmware/src/vstream.h). The format of the brightness rows comes from c5vrx-groundstation.

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 2 | `C5 56` |
| 2 | 1 | Flags. Bit 0: 4 bits per pixel, high half first. Bit 1: PAL. Bit 2: color |
| 3 | 1 | Picture number |
| 4 | 2 | Row |
| 6 | 2 | Width |
| 8 | 2 | Height |
| 10 | width, or width / 2 | Pixels |
| end | 2 | CRC-16/CCITT-FALSE of bytes 2 up to the end of the pixels |

Every fourth row of a 160 x 120 picture with 4 bits per pixel can be followed by the color of the same row, if the signal has a color burst. That packet repeats the header with bit 2 set and holds 40 bytes, one for four pixels: Cb in the high half and Cr in the low half, each as 8 + 16 x difference between 0 and 15, so 8 is no color. The CRC follows as in the other packets. The C5 sends no color for PAL.

Console text can appear between packets. Look for `C5 56`, check the CRC, and skip what does not match. Send `V` to start or stop the video and `B` to change the bits per pixel. The other keys are in [the README of the program](../video/firmware/README.md#keys).

## Android: the C5 alone

The app is in `android/`. Each package has one subject, in `app/src/main/java/org/espdroid/app/`:

| Package | Subject | Needs Android |
| --- | --- | --- |
| `stream` | Splits the bytes into rows and text, and puts the rows in a picture | No |
| `receiver` | Runs a connection: recognizes the firmware, starts the video, tunes the channel | No |
| `capture` | Draws the picture, and saves photos and MP4 recordings | Yes |
| `image` | Contrast, noise and colors | No |
| `finder` | The beeps to find a lost drone | Only to play them |
| `share` | Shows the video in the browser of other phones, with a QR code | Only to read the picture |
| `boards` | Learns which board is for video and which one is for control | No |
| `control` | Runs a [control session](control.md) on the other board | No |
| `demo` | Stands in for each board, with the same packets, text and keys | No |
| `usb` | Finds the boards, asks for access and reads its port | Yes |
| `ui` | The only screen | Yes |

Choices that matter with a real board:

- **It never touches DTR or RTS.** Their sequences restart the board.
- **It asks for the status before anything else.** Every ESP32-C3, C5, C6 and S3 has the same USB numbers, and other firmware would obey the keys in its own way. The status key changes nothing in C5VRX, which also writes a line at least every 5 seconds. The other keys wait until the board identifies itself.
- **`V` and `B` are toggles.** The app reads the answer before it sends one again.
- **Four reads wait at the same time**, so that the board does not have to pause between them.
- **A channel is reached step by step.** Every version of the firmware has keys for the next band and the next channel, so the app presses one, waits until the board reports the change, and goes on. It takes 12 presses at most.
- **The signal strength comes from the gain.** The board changes its gain to keep the signal at a constant level, and reports it once per second. In the recordings of the C5VRX project the gain goes from about 20 beside the drone to 83 without a signal. The app shows that range as 100 to 0. It gives no direction and no distance.
- **A drone shows up on several channels of a scan.** The app keeps the best channel of those less than 10 MHz apart, and leaves out those more than 3 MHz off centre, which is also the limit of the firmware.
- **It asks for 4 bits per pixel**, which almost doubles the pictures per second.

### What the app says

| Message | Meaning |
| --- | --- |
| No board found | The cable only charges, or the phone does not power USB devices |
| The board does not run a firmware this app knows | It did not answer as C5VRX or as the control firmware in 6 seconds |
| This firmware does not send video over USB | It is C5VRX without the USB video. Write [the program of the C5](../video/firmware/README.md) |
| No video. Is the drone on? | The receiver works, but there is no signal on this channel. Use Scan |

## iPhone: the C5 with an S3

Apple gives iPhone apps no access to a USB serial port. USB cameras work on iPad, but an Apple engineer confirms in the [developer forum](https://developer.apple.com/forums/thread/775883) that they do not on an iPhone 15 Pro. Two ways remain:

1. **Wi-Fi, which exists.** ESP-VRX wires the C5 to an S3. The S3 opens its own Wi-Fi network and serves the picture as a web page: 320 x 240 in colour, up to 30 pictures per second, as reported by its author. It has a photo of it running on an iPhone.
2. **USB cable, to be written.** The S3 presents itself as a USB network card (CDC-NCM) and serves the same page over the cable. The iPhone needs no driver for this. There is a known fault to avoid: an iPhone often sends nothing until the board repeats its link notification, as described in this [Pico SDK report](https://github.com/raspberrypi/pico-sdk/issues/3324).

The USB MIDI adapter of the reference app solves the same problem for short messages. MIDI is a poor fit for video.

## Better picture on Android

fpvDROID with an RTL8812BU adapter shows colour video, and its author measured an average delay of 12 ms. Its README recommends the TP-Link Archer T4U v3 and T3U Plus. The installer is `reference/releases/fpvdroid.apk` (version 1.3.1), and there is one for Mac beside it.

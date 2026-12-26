# Video from an ESP32-C5 to a phone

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

The firmware in `reference/c5vrx-groundstation` sends one packet per row: a 10-byte header, the pixels and a 2-byte checksum. A 320 x 240 picture takes 79,680 bytes with 8 bits per pixel, or 41,280 with 4 bits.

ESP-VRX reports about 11 pictures of 28 KB per second over the same kind of port on an ESP32-S3, close to 300 KB/s. At that rate the C5 would show **about 4 pictures per second with 8 bits, or 7 with 4 bits**. These are calculations, not measurements. The C5 may be faster or slower, since it decodes the video at the same time.

This is enough to see that the camera works. It is **not enough to fly**.

## Packet format

Little endian, defined in `reference/c5vrx-groundstation/vidcap/vstream.h`.

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 2 | `C5 56` |
| 2 | 1 | Flags. Bit 0: 4 bits per pixel, high half first. Bit 1: PAL |
| 3 | 1 | Picture number |
| 4 | 2 | Row |
| 6 | 2 | Width |
| 8 | 2 | Height |
| 10 | width, or width / 2 | Pixels |
| end | 2 | CRC-16/CCITT-FALSE of bytes 2 up to the end of the pixels |

Console text can appear between packets. Look for `C5 56`, check the CRC, and skip what does not match. Send `V` to start or stop the video and `B` to change the bits per pixel.

## Android: the C5 alone

1. Open the port with the approach of `CdcPort.java` ([phone-apps.md](phone-apps.md#android-usb)).
2. Read blocks of 16 KB on a dedicated thread. The reference app reads 64 bytes at a time, which suits short text but is too slow here.
3. Rebuild the rows in a plain class without Android imports, so that it can be tested on the computer with a recorded stream.
4. Draw into a `SurfaceView` from native code. Do not pass pictures through React Native.
5. Use React Native, or a plain Android screen, only for the channel buttons and the state of the connection.

## iPhone: the C5 with an S3

Apple gives iPhone apps no access to a USB serial port. USB cameras work on iPad, but an Apple engineer confirms in the [developer forum](https://developer.apple.com/forums/thread/775883) that they do not on an iPhone 15 Pro. Two ways remain:

1. **Wi-Fi, which exists.** ESP-VRX wires the C5 to an S3. The S3 opens its own Wi-Fi network and serves the picture as a web page: 320 x 240 in colour, up to 30 pictures per second, as reported by its author. It has a photo of it running on an iPhone.
2. **USB cable, to be written.** The S3 presents itself as a USB network card (CDC-NCM) and serves the same page over the cable. The iPhone needs no driver for this. There is a known fault to avoid: an iPhone often sends nothing until the board repeats its link notification, as described in this [Pico SDK report](https://github.com/raspberrypi/pico-sdk/issues/3324).

The USB MIDI adapter of the reference app solves the same problem for short messages. MIDI is a poor fit for video.

## Better picture on Android

fpvDROID with an RTL8812BU adapter shows colour video, and its author measured an average delay of 12 ms. Its README recommends the TP-Link Archer T4U v3 and T3U Plus. The installer is `reference/releases/fpvdroid.apk` (version 1.3.1), and there is one for Mac beside it.

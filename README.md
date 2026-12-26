# esp-droid

Watch the analog 5.8 GHz video of an FPV drone on a phone, received by an ESP32-C5 and carried over USB. Control the drone on the bench with an ESP32-C3. Or do both, with the two boards.

**State:** the Android app is written and tested on a computer with simulated boards. It has not been tried on a phone or with a board yet. For iPhone there are only instructions.

## What to know first

1. **fpvDROID does not work with an ESP32.** It needs a USB Wi-Fi adapter with the Realtek RTL8812BU chip, which sends 40 million raw samples per second over USB 3. The phone does all the decoding.
2. **An ESP32-C5 can receive the same video**, but its USB port is a 12 Mbit/s serial port. The picture has to be decoded on the board and sent small and in grey.
3. **An iPhone app cannot open that serial port.** An iPhone needs a second board, such as an ESP32-S3, between the C5 and the cable.

| Goal | Android | iPhone |
| --- | --- | --- |
| ESP32-C5 alone, by USB | This app, with firmware that exists | Not possible. It can watch through an Android phone that runs this app |
| ESP32-C5 with ESP32-S3, by Wi-Fi | Exists, opens in the browser | Exists, opens in Safari |
| ESP32-C5 with ESP32-S3, by USB | Not needed | Possible. Firmware and app have to be written |
| RTL8812BU adapter | Exists: fpvDROID | Not possible |

## The Android app

It needs Android 8 or later and a phone that can power USB devices. Build it with JDK 17 and an Android SDK that has platform 37 and Build Tools 37.0.0:

```sh
android/build.sh
```

This runs the tests and leaves `build/esp-droid-debug.apk`. Copy that file to the phone and open it to install. **Try without a board** simulates the video, the control or both, through the same code as the real boards.

The app recognizes each board by its firmware:

| Connect | To |
| --- | --- |
| ESP32-C5 | Watch |
| ESP32-C3 with the bench firmware | Control. [How it works and its limits](docs/control.md) |
| Both, through a hub | Watch and control at the same time |

With video, the app can scan every channel or go straight to one of the 48, show the strength of the signal, beep faster as you get closer to a lost drone, list the drones that a scan finds, save photos and recordings, and improve the contrast and noise of the picture. Another phone, an iPhone included, can watch in its browser over the same Wi-Fi or over the hotspot of the Android phone. That is off until you start it, and works only with the full address or its QR code.

The only Android permissions are for the local network, for that last function. The colors of the controls and of the signal can be changed on the start screen.

## Which board

| Board | Receives 5.8 GHz video | Use |
| --- | --- | --- |
| **Seeed Studio XIAO ESP32-C5** | Yes | The receiver. C5VRX, ESP-VRX and the USB video firmware are written for it |
| ESP32-C6 Super Mini | No, its radio is 2.4 GHz only | None in this project. Like the C5, it only has a serial USB port, so it cannot serve as the bridge to an iPhone |
| ESP32-S3 with native USB | No | The bridge to an iPhone |

The XIAO ESP32-C5 needs a 5.8 GHz antenna on its small U.FL connector. Never power it without one.

## When the board arrives

Remove the propellers, and do this on the ground.

1. Connect the antenna to the board. Connect it to the computer with a USB data cable and make a full copy of its flash.
2. Install the C5VRX firmware with USB video, `reference/c5vrx-groundstation/firmware/bin`. Its author has only tested it in simulation. `flash_args` lists the address of each file.
3. Check it on the computer before using a phone. This saves every picture that arrives. It needs Python 3 with numpy and Pillow, and prints the pictures per second:

   ```sh
   python3 reference/c5vrx-groundstation/host/c5vrx_usbcam.py --serial <port> --four-bit --png-dir build/pictures
   ```

4. On Android, install the app, connect the board and accept the USB request. If something fails, [docs/usb-video.md](docs/usb-video.md#what-the-app-says) explains each message.
5. On iPhone, start with [ESP-VRX](reference/ESP-VRX/README.md) over Wi-Fi. It needs an ESP32-S3 as well.

## Contents

| Path | Subject |
| --- | --- |
| [android/](android/) | The Android app |
| [docs/phone-apps.md](docs/phone-apps.md) | How phone apps for Android and iPhone are built, and what to reuse |
| [docs/usb-video.md](docs/usb-video.md) | What the C5 can send over USB, and the plan for each phone |
| [docs/sources.md](docs/sources.md) | Every project downloaded, its license and what it is good for |
| `reference/` | The downloaded projects. Not part of this repository |
| `tools/fetch_references.sh` | Downloads them again, at the same versions |

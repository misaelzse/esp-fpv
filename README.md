# esp-droid

Watch the analog 5.8 GHz video of an FPV drone on a phone, received by an ESP32-C5 and carried over USB.

**State:** reference material and instructions only. There is no app here yet, and nothing in this folder has been tried on a board.

## What to know first

1. **fpvDROID does not work with an ESP32.** It needs a USB Wi-Fi adapter with the Realtek RTL8812BU chip, which sends 40 million raw samples per second over USB 3. The phone does all the decoding.
2. **An ESP32-C5 can receive the same video**, but its USB port is a 12 Mbit/s serial port. The picture has to be decoded on the board and sent small and in grey.
3. **An iPhone app cannot open that serial port.** An iPhone needs a second board, such as an ESP32-S3, between the C5 and the cable.

| Goal | Android | iPhone |
| --- | --- | --- |
| ESP32-C5 alone, by USB | Possible. Firmware exists, the app has to be written | Not possible |
| ESP32-C5 with ESP32-S3, by Wi-Fi | Exists, opens in the browser | Exists, opens in Safari |
| ESP32-C5 with ESP32-S3, by USB | Not needed | Possible. Firmware and app have to be written |
| RTL8812BU adapter | Exists: fpvDROID | Not possible |

## Which board

The projects here are written for the **Seeed Studio XIAO ESP32-C5** or for boards with an ESP32-C5-WROOM-1 module. Only the C5 has 5 GHz radio: a C3, C6 or S3 cannot receive this video. Look at the exact name on the board before writing any firmware, since the pins differ.

## When the board arrives

Remove the propellers, and do this on the ground.

1. Connect the antenna to the board. Connect it to the computer with a USB data cable and make a full copy of its flash.
2. Install the C5VRX firmware with USB video, `reference/c5vrx-groundstation/firmware/bin`. Its author has only tested it in simulation. `flash_args` lists the address of each file.
3. Check it on the computer before using a phone. This saves every picture that arrives. It needs Python 3 with numpy and Pillow, and prints the pictures per second:

   ```sh
   python3 reference/c5vrx-groundstation/host/c5vrx_usbcam.py --serial <port> --four-bit --png-dir build/pictures
   ```

4. On Android, write the app described in [docs/usb-video.md](docs/usb-video.md).
5. On iPhone, start with [ESP-VRX](reference/ESP-VRX/README.md) over Wi-Fi. It needs an ESP32-S3 as well.

## Contents

| Path | Subject |
| --- | --- |
| [docs/phone-apps.md](docs/phone-apps.md) | How phone apps for Android and iPhone are built, and what to reuse |
| [docs/usb-video.md](docs/usb-video.md) | What the C5 can send over USB, and the plan for each phone |
| [docs/sources.md](docs/sources.md) | Every project downloaded, its license and what it is good for |
| `reference/` | The downloaded projects. Not part of this repository |
| `tools/fetch_references.sh` | Downloads them again, at the same versions |

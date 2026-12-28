# Downloaded projects

The exact commits are in [tools/references.txt](../tools/references.txt). Descriptions come from each project's own documentation. Two projects have been built and run on a board here, together: `C5VRX` and the USB video of `c5vrx-groundstation` are the base of [video/firmware](../video/firmware/README.md). None of the others has.

## fpvDROID and its variants

These need an RTL8812BU adapter, not an ESP32.

| Folder | What it is |
| --- | --- |
| `fpvDROID` | The original by Auburn: Android, Windows, Linux, macOS and a web version. Start with `docs/development.md` |
| `wifi-sdr` | The library that turns the adapter into a radio receiver |
| `releases` | Installers of version 1.3.1 for Android and Mac, from the project's releases page |
| `fpvDROID-windows` | Native Windows version |
| `fpvDROID-desktop` | Linux and Windows version |
| `fpvDROID-CN` | Chinese translation, web and desktop |
| `fpvdroid-macos-docker` | Web receiver for Mac with Docker, and an experimental ELRS monitor |
| `analog-fpv-stick` | A simple viewer and recorder for laptops |
| `forks/Piroman1200` | The fork with the most changes of its own (399 commits) |
| `forks/Drone-TechUK` | Web version with HDZero, and Meta Quest |
| `forks/devilcg` | Output to goggles |
| `forks/apoorv1in` | Adds fpvOS, a link with replies to the air unit. **It transmits** |
| `forks/L1cardo` | HarmonyOS version |

GitHub lists 82 forks. At least 13 have commits of their own when compared with the original's main branch. The five with the most are here.

Guide with photos: [Oscar Liang](https://oscarliang.com/analog-android-phone-fpvdroid/).

## Receivers with an ESP32-C5

| Folder | What it is | Use it for |
| --- | --- | --- |
| `C5VRX` | The receiver on which the others are based. Its output is an analog video signal through seven resistors | Radio and demodulation, base of [video/firmware](../video/firmware/README.md) |
| `c5vrx-groundstation` | C5VRX plus a patch that sends grey video over USB, with ready-made firmware. **Tested by its author only in simulation** | Origin of the USB video in [video/firmware](../video/firmware/README.md), which replaces its firmware |
| `ESP-VRX` | C5 with an S3 that shows colour video in a phone's browser by Wi-Fi | iPhone, and the S3 side of a USB version |
| `FPV_Intercept` | Decodes on the C5 alone and shows it on the board's own screen. `GRAB` sends one picture by USB | Decoding without a second board |
| `FPVBox` | C5 with a P4 that appears as a USB camera. Its own list marks the video tests as pending | A faster design |
| `widscan58-android` | Android app that opens a C5 by USB and shows which channels are in use | A small example of an app with this chip |

## Licenses

| License | Projects |
| --- | --- |
| GPL-2.0 (`wifi-sdr`: version 2 only) | `fpvDROID`, `wifi-sdr`, `fpvDROID-windows`, `fpvDROID-desktop` |
| GPL-3.0 | `C5VRX`, `ESP-VRX`, `FPV_Intercept`, `FPVBox`, `widscan58-android` |
| MIT | `c5vrx-groundstation`. The firmware it patches is GPL-3.0 |
| Unlicense | `analog-fpv-stick` |

**Do not mix code from the first two rows in one published program**: GPL version 2 only and GPL version 3 are not compatible. Reading both is fine. The forks derive from GPL-2.0 code. `fpvDROID-CN` and `fpvdroid-macos-docker` have no license file, so ask before reusing their code.

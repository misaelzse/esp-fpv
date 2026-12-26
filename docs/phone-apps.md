# How the phone apps were built

The reference app is one Expo app for Android and iPhone that talks to an ESP32-C3 by USB. Its full source and history are in `reference/phone-app`, branch `phones`. Paths below are relative to that folder.

**What has been tested:** the Android package is built and verified by script, and the iPhone app runs in the simulator with a simulated board. Neither the iPhone app on a real iPhone nor the USB MIDI adapter has been tried on hardware.

## Structure

| Part | Where | Shared by both phones |
| --- | --- | --- |
| Screens, in React Native | `mobile/src/` | Yes |
| Protocol, in JavaScript | `engine/`, started by `mobile/native/engine.js` | Yes |
| USB on Android, in Java | `android/app/src/main/java/org/example/app/`, `mobile/native/*.java` | No |
| USB MIDI on iPhone, in Swift | `ios/App/MIDIPort.swift`, `mobile/modules/engine/ios/` | No |
| Text and choices that differ | `mobile/src/platform.js` | |
| Choice of native module | `mobile/src/engine.js`, `mobile/src/engine.ios.js` | |

Versions: Expo 54.0.38, React Native 0.81.5, React 19.1.0. Minimum systems: Android 8 (SDK 26) and iOS 16.

**Expo Go is not enough.** It only contains its own native modules, so the app has to be compiled with the USB code inside.

## Build

| Command | Result | Needs |
| --- | --- | --- |
| `mobile/build.sh` | `build/reference-app.apk`, signed with a local test key | Node 22.15, JDK 17, Android SDK 36, NDK |
| `mobile/build-ios.sh simulator` | App for the simulator | Mac, Xcode, CocoaPods |
| `mobile/build-ios.sh prepare` | `mobile/ios/ReferenceApp.xcworkspace`, to sign and run on an iPhone | The same, and an Apple account in Xcode |

`expo prebuild` generates the native projects. Then `mobile/scripts/stage.mjs` adds our Java files, the USB filter and the manifest entries. `mobile/scripts/stage-ios.mjs` prepares the iPhone module. Never edit the generated `mobile/android` and `mobile/ios` by hand.

To run on an iPhone: open the workspace, choose your team under **Signing & Capabilities**, connect the phone and press **Run**.

To install on Android: `adb install -r build/reference-app.apk`, or open the file on the phone.

## Android USB

The part to reuse is `CdcPort.java`, with the permission handling of `UsbBridge.java`.

1. The manifest declares `android.hardware.usb.host` and a filter for `USB_DEVICE_ATTACHED`. The filter uses decimal numbers: vendor 12346 and product 4097, which are `303a:1001`. The ESP32-C5 reports the same numbers.
2. Android asks the person for permission. Check `hasPermission` before every connection.
3. Claim both interfaces, control and data. Set the line coding, then raise DTR once. Leave RTS alone: DTR and RTS sequences restart the board.
4. Read and write with `bulkTransfer` on one dedicated thread.
5. A read that returns -1 may be a timeout or an unplugged board. `CdcPort.Health` tells them apart by the time it took and a status request.
6. Release both interfaces when closing, even after an error.

## iPhone

An iPhone app cannot open the serial port of an ESP32. The reference app uses an ESP32-S3 that presents itself as a USB MIDI device (`adapter/`), because iOS gives every app access to MIDI. For video see [usb-video.md](usb-video.md#iphone-the-c5-with-an-s3).

## Problems already solved

| Problem | Solution |
| --- | --- |
| Xcode refuses dependencies that ask for an iOS older than 15 | `mobile/plugins/ios-pod-targets.js` raises them to the minimum of the app |
| The JavaScript bundle fails when the project is under a symbolic link | `mobile/build-ios.sh` writes `ios/.xcode.env.updates` with the real path |
| An update does not install over the previous one | Keep the package name and the signing key. The test key is created once in `android/.android-cache` and is never published |
| The app closes when USB code throws | Guard every task that runs on the USB thread, as in `UsbBridge.guarded` |
| Tests need a board | Keep the protocol free of phone code, and test it against a simulated board |

## What to change for video

Reuse the build scripts, the manifest entries and `CdcPort`. Leave out the hidden WebView, the encryption and the message protocol. Use a new package name, so that both apps can be installed together.

# ESP32-C6 radio monitor

[Español](README.md) · [macOS launcher](../../web/Abrir.command) · [Local monitor](http://127.0.0.1:8785/?radio=c6)

The LiteRadio remains the only controller. The C6 listens to the model's configured 2.4 GHz ExpressLRS 3.x LoRa link at 250 Hz, including scheduled replies from the receiver. Only the C6 needs a USB data connection. The monitor has no ELRS transmitter, servo outputs or aircraft USB interface. Vendor PHY startup calibration may briefly use the transmitter internally. This has not been measured. This board cannot receive 5.8 GHz analog video.

## Try a configured board

1. Plug the C6 into a data port. On macOS, double-click **web/Abrir.command** and select **Radio → ESP32-C6**. Alternatively run `node ../../web/server.mjs --open --radio` here. The server binds to loopback. Desktop Chrome or Edge accesses the board directly via Web Serial.
2. Click **Connect ESP32-C6** and choose the board. The page checks the firmware identity and queries whether a profile exists. Close other serial monitors first. With an empty profile store, enter your existing ELRS binding phrase and tap **Link**. The app reads back the status before listening.
3. Keep the drone off. Turn on the wireless LiteRadio, with throttle low and arm switch off. Move the right stick and the two three-position switches. Facing the sticks, SB on the left is AUX2 and SC on the right is AUX3. The switch readings require counter synchronization.
4. To check return telemetry, keep the radio on, arm off, throttle low and other sticks centered. Remove the props and flight battery. Keep the video antenna fitted and provide airflow. Power the AIR65 briefly from USB for about 20 seconds. A USB supply is enough for this test. Disconnect power afterward. Follow [Betaflight bench safety](https://betaflight.com/docs/wiki/guides/current/Safety).
5. Check that **Replies** increases and stops increasing when the aircraft is disconnected while **Readings** continues. Use **Disconnect** to release the port. USB sessions end after ten minutes.

The indicated [telemetry ratio](https://www.expresslrs.org/info/telem-bandwidth/) comes from the radio. A 250 Hz link at 1:64 offers one return opportunity per 256 ms. The monitor requires a valid type-3 response on a scheduled slot before counting a reply. A preamble alone never counts. Link quality comes from the receiver. The CRSF counter requires a complete, checksum-validated embedded frame. Missing or stale mode and voltage are displayed as a dash. A measured zero is distinct from a missing value. The activity graph spans eight seconds. The C6 samples a subset of packets.

## Verification

Before the integration, a physical ESP32-C6FH4 revision 0.2 with 4 MiB flash passed 128 out of 128 capture checks on the earlier monitor firmware. A 26-second test yielded 1,627 verified control readings with a median 12 ms gap. The web monitor's JavaScript accepted 1,076 readings over a terminal USB adapter in 15 seconds. First channels appeared at 949 ms and both switches at 2,070 ms in that run. The controls were stationary. Movement and live AIR65 return telemetry still need physical verification with this board. The C3 bench results are separate.

Eleven synthetic tests cover cancellation, another profile, bad CRC, an absent aircraft and seven runs with two-way data and a temporary signal outage. The browser test uses a simulated serial device for layout, disconnect and reconnect checks. No fake transport ships with the web page.

## Build and check

Use ESP-IDF 6.2 with the ESP32-C6 RISC-V tools. The tested IDF checkout was `25fe69f9`. Set `ESP_SDR` to an [ESP-SDR](https://github.com/ESPARGOS/esp-sdr) checkout containing the revision in [upstream-commit.txt](../firmware/upstream-commit.txt). The build script archives the exact RF support sources into the ignored build directory and never flashes anything.

```sh
cd radio/c6
. "$HOME/esp/esp-idf/export.sh"
ESP_SDR="$HOME/esp/esp-sdr" ./build.sh
python3 tests/radio.py
node --test ../../web/tests/radio.test.mjs ../../web/tests/profile.test.mjs
```

The build checks the target, partition addresses, image digests, linker bounds and monitor interface imports. The two dump banks use 16,384 IQ pairs each at 16 MS/s. The second bank starts 128 KiB above the first. The monitor checks the bank transition before passing samples to the shared channel filter and decoder. The device-specific capture logic is based on [ESP-SDR ring capture](https://github.com/ESPARGOS/esp-sdr/blob/3ab3b65bb62f2d9427ee33c2c3b627427e729294/main/common/ring_capture.c).

| Image or region | Start | Notes |
|---|---|---|
| Bootloader | 0x0000 | ESP32-C6 only |
| Partition table | 0x8000 | 4 MiB layout |
| NVS | 0x9000 | Stores the model profile |
| PHY | 0xf000 | Radio calibration |
| Reserved gap | 0x10000 | Preserve through 0x5ffff, including 0x50000 |
| Monitor app | 0x60000 | Factory partition, 0x160000 bytes |

Only provision a compatible board after checking its identity and backing up its flash. Verify the generated `build/flash_args` against this table. Use separate images. A merged flat image can overwrite the reserved gap. The original C3 images have a different target and layout. The monitor does not change the LiteRadio or AIR65 binding. Use the owner's configured model profile only. An unconfigured monitor supports the existing local `ELRSPHRASE` setup command from [elrs_uid.h](../firmware/src/elrs_uid.h). The resulting profile is stored in plaintext NVS. Keep backups private. See [ExpressLRS binding](https://www.expresslrs.org/quick-start/binding/).

With Playwright, Chromium and WebKit installed, use `node ../../web/tests/flight.cjs`. The test starts its own local viewer. The optional hardware test uses Node 20+, Python 3 and pyserial, opens only the specified USB device and releases it after a short test. Close the web monitor before running it. Use your own port and USB serial number.

```sh
PYTHON=python3 node tests/board.mjs "$PORT" "$USB_SERIAL" 15
```

The test prints counters and channel ranges. A successful RC result does not certify that the aircraft replied. The monitor never sends a flight command, never requests arming and never assumes a battery is present.

[LiteRadio 3 photo by BETAFPV](https://betafpv.com/products/literadio-3-radio-transmitter)

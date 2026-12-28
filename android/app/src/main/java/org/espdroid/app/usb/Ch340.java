package org.espdroid.app.usb;

import java.io.IOException;

/** CH340G UART for esp-fpv, fixed 115200 8N1. Leave DTR and RTS alone.
 * Register names and baud formula follow the CH341 serial driver documented in docs/usb-radio.md. */
final class Ch340 {
    interface Request { int send(int request, int value, int index); }

    private static final int FACTOR = 0x10000 - 1532620800 / 115200;
    private Ch340() {}

    static void setup(Request port) throws IOException {
        if (port.send(0xa1, 0, 0) != 0
                || port.send(0x9a, 0x1312, (FACTOR & 0xff00) | 0x83) != 0
                || port.send(0x9a, 0x0f2c, FACTOR & 0xff) != 0
                || port.send(0x9a, 0x2518, 0xc3) != 0)
            throw new IOException("CH340 setup failed");
    }
}

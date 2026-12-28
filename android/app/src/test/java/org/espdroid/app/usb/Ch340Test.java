package org.espdroid.app.usb;

import static org.junit.Assert.*;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.junit.Test;

public final class Ch340Test {
    @Test public void onlyInitializesUartAt115200WithNoResetLines() throws Exception {
        List<String> commands = new ArrayList<>();
        Ch340.setup((request, value, index) -> {
            commands.add(String.format(Locale.ROOT, "%02x %04x %04x", request, value, index));
            return 0;
        });
        assertEquals(List.of("a1 0000 0000", "9a 1312 cc83", "9a 0f2c 0008", "9a 2518 00c3"), commands);
    }
    @Test public void rejectFailedBridgeSetup() {
        assertThrows(IOException.class, () -> Ch340.setup((r, v, i) -> -1));
    }
}

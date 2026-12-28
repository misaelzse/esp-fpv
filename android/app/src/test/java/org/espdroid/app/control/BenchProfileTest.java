package org.espdroid.app.control;

import static org.junit.Assert.*;
import java.nio.charset.StandardCharsets;
import org.espdroid.app.boards.BoardProbe;
import org.espdroid.app.receiver.Link;
import org.junit.Test;

public final class BenchProfileTest {
    private static final class Wire implements Link {
        boolean bridge=true, known=true, paired, button;
        int saves, queries;
        long time;
        String pending="";

        public boolean serialBridge() {return bridge;}
        public void write(byte[] bytes) {
            String cmd = new String(bytes, StandardCharsets.US_ASCII);
            queries++;
            pending = switch (cmd) {
                case "ID?\n" -> known ? BoardProbe.ESP8266_ID + "\r\n" : "UNKNOWN\n";
                case "ELRSUID?\n" -> paired ? "ELRSUID SET\n" : "ELRSUID NONE\n";
                case "ELRSPHRASE setup example\n" -> {
                    assertFalse(paired);
                    saves++;
                    paired = button;
                    yield button ? "OK\n" : "ERR setup\n";
                }
                default -> throw new AssertionError("Unexpected command");
            };
        }
        public int read(byte[] b) {
            time += 3;
            if (pending.isEmpty()) return 0;
            b[0] = (byte)pending.charAt(0);
            pending = pending.substring(1);
            return 1;
        }
        public void close() {}
    }

    @Test public void emptyBoardRequiresButtonAndReadBackWithNoAutomaticStart() {
        Wire wire = new Wire();
        BenchProfile profile = new BenchProfile(wire, () -> wire.time);
        assertEquals(BenchProfile.Result.EMPTY, profile.setup(null));
        assertEquals(0, wire.saves);
        char[] phrase = "setup example".toCharArray();
        assertEquals(BenchProfile.Result.DENIED, profile.setup(phrase));
        assertArrayEquals(new char[phrase.length], phrase);
        wire.button = true;
        assertEquals(BenchProfile.Result.SAVED, profile.setup("setup example".toCharArray()));
        assertEquals(BenchProfile.Result.EXISTS, profile.setup("other".toCharArray()));
        assertEquals(2, wire.saves);
    }

    @Test public void otherHardwareAndLineBreaksAreRejectedBeforeAnyProfileWrite() {
        Wire wire = new Wire();
        BenchProfile profile = new BenchProfile(wire, () -> wire.time);
        wire.bridge = false;
        assertEquals(BenchProfile.Result.ERROR, profile.setup(null));
        assertEquals(0,wire.queries);
        wire.bridge = true;
        wire.known = false;
        assertEquals(BenchProfile.Result.ERROR, profile.setup(null));
        assertEquals(1,wire.queries);
        wire.known = true;
        assertEquals(BenchProfile.Result.DENIED, profile.setup("first\nsecond".toCharArray()));
        assertEquals(BenchProfile.Result.DENIED, profile.setup(new char[97]));
        assertEquals(0, wire.saves);
    }
}

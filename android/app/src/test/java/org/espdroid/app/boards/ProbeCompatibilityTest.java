package org.espdroid.app.boards;

import static org.junit.Assert.*;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.espdroid.app.receiver.Link;
import org.junit.Test;

public final class ProbeCompatibilityTest {
    private static final class Wire implements Link {
        final String identity;
        final boolean bridge;
        boolean closed;
        String queue = "", commands = "";
        long now;

        Wire(String identity, boolean bridge) { this.identity = identity; this.bridge = bridge; }
        public boolean serialBridge() { return bridge; }

        public void write(byte[] b) {
            String s = new String(b, StandardCharsets.US_ASCII);
            commands += s;
            queue += switch (s.trim()) {
                case "T" -> identity.startsWith("STATUS ") ? identity + "\n" : "ERR command\r\n";
                case "CONTROLS?" -> identity.equals("CONTROLS 1") ? "CONTROLS 1\n" : "ERR command\n";
                case "ID?" -> identity + "\n";
                case "BENCH65" -> "BENCH65 READY 2\n";
                default -> throw new AssertionError(s);
            };
        }

        public int read(byte[] b) {
            now += 10;
            if (queue.isEmpty()) return 0;
            b[0] = (byte)queue.charAt(0);
            queue = queue.substring(1);
            return 1;
        }

        public void close() { closed = true; }
    }

    @Test public void c3ProbeErrorsNeverReachTheStartOfControl() throws Exception {
        Wire io = new Wire("CONTROLS 1", false);
        BoardProbe probe = new BoardProbe(io, () -> io.now);
        assertEquals(BoardKind.CONTROL, probe.identify());
        assertEquals("\nT\nCONTROLS?\n", io.commands);
        Link handoff = probe.link();
        handoff.write("\nBENCH65\n".getBytes(StandardCharsets.US_ASCII));
        byte[] data = new byte[7];
        StringBuilder received = new StringBuilder();
        int n;
        while ((n = handoff.read(data)) > 0) received.append(new String(data, 0, n, StandardCharsets.US_ASCII));
        assertEquals("BENCH65 READY 2\n", received.toString());
    }

    @Test public void c6RequiresTheExactReadOnlyIdentity() throws Exception {
        for (String id : List.of(BoardProbe.C6_ID, BoardProbe.C6_ID + " extra", BoardProbe.ESP8266_ID, "")) {
            Wire io = new Wire(id, false);
            BoardProbe probe = new BoardProbe(io, () -> io.now);
            assertEquals(id.equals(BoardProbe.C6_ID) ? BoardKind.MONITOR : BoardKind.UNKNOWN, probe.identify());
            assertEquals("\nT\nCONTROLS?\n\nID?\n", io.commands);
        }
    }

    @Test public void aGenericUsbAdapterGetsOnlyTheIdentityQuestion() throws Exception {
        for (String id : List.of("CONTROLS 1", BoardProbe.C6_ID, BoardProbe.ESP8266_ID, "ERR command")) {
            Wire io = new Wire(id, true);
            BoardProbe probe = new BoardProbe(io, () -> io.now);
            boolean isTx = id.equals(BoardProbe.ESP8266_ID);
            assertEquals(isTx ? BoardKind.TX8266 : BoardKind.UNKNOWN, probe.identify());
            assertEquals(isTx ? "\nID?\n" : "\nID?\n\nID?\n", io.commands);
        }
    }

    @Test public void aHubMayOfferBothTransmittersWithoutStartingEither() {
        Wire video = new Wire("STATUS channel=R1", false);
        Wire c6 = new Wire(BoardProbe.C6_ID, false);
        Wire c3 = new Wire("CONTROLS 1", false);
        Wire usb = new Wire(BoardProbe.ESP8266_ID, true);
        Wire second = new Wire(BoardProbe.C6_ID, false);
        Boards b = Boards.identify(List.of(video, usb, c3, c6, second), System::currentTimeMillis);
        assertNotNull(b.video());
        assertNotNull(b.monitor());
        assertNotNull(b.control());
        assertNotNull(b.tx8266());
        assertTrue(second.closed);
        assertFalse(usb.commands.contains("BENCH65"));
        assertFalse(c3.commands.contains("BENCH65"));
        b.close();
        assertTrue(usb.closed && video.closed && c6.closed && c3.closed);
    }
}

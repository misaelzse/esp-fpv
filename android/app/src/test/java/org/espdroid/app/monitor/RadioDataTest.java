package org.espdroid.app.monitor;

import static org.junit.Assert.*;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import org.espdroid.app.receiver.Link;
import org.junit.Test;

public final class RadioDataTest {
    private static final String STICKS = "C 2155 1500 1500 989 1500 1000 1503 1503 1000 1000";
    private static final String STAT = "STAT 6215 477 0 5 1 322 1 64 7 0 0 0 16383 0 0 0 -1";
    private static final String LINK = "LINK 6300 93 52 0 4 1";

    @Test public void noMovementIsRequiredAndNoTurnIsCountedOnItsOwn() {
        RadioData s = new RadioData();
        assertTrue(s.line(STICKS, 5));
        assertTrue(s.line(STAT, 6));
        assertFalse(s.read(7).response());
        assertTrue(s.line(LINK, 12));
        assertTrue(s.line("BAT 6400 0 0 0", 25));
        assertTrue(s.line("MODE 6500 ANGL*", 50));
        for (int time = 256; time <= 18000; time += 256) {
            s.line(STICKS, time);
            assertTrue(s.line("RX " + (6500 + time), time));
            RadioData.Reading v = s.read(time);
            assertTrue(v.response());
            if (time <= 16000) {
                assertEquals("ANGL*", v.mode());
                assertEquals(time - 50, v.modeAge());
                assertEquals(0, v.centivolts());
            } else if (time >= 17000) {
                assertEquals("", v.mode());
                assertEquals(-1, v.centivolts());
            }
        }
    }

    @Test public void immediateModeUpdatesAndLossOrMismatchClearsReadings() {
        RadioData s = new RadioData();
        s.line(STICKS, 10);
        s.line(LINK, 20);
        s.line("MODE 7000 HOR*", 80);
        s.line("MODE 7100 !FS!", 90);
        assertEquals("!FS!", s.read(91).mode());
        assertFalse(s.line("MODE 7100 ANGL", 95));
        s.line("LINK 7200 99 52 0 4 0", 100);
        s.line("MODE 7201 ANGL*", 110);
        assertTrue(s.read(115).mismatch());
        assertEquals("", s.read(115).mode());
        s.line("LOST", 125);
        assertNull(s.read(125).channels());
        s.line(STICKS, 155);
        assertFalse(s.read(160).response());
        s.line("MODE 7301 ANGL*", 180);
        assertNull(s.read(631).channels());
        s.line(STICKS, 640);
        assertFalse(s.read(640).response());
        assertEquals("", s.read(640).mode());
    }

    @Test public void olderFirmwareCanReportAStationaryReturnInCountersOnly() {
        RadioData s = new RadioData();
        s.line(STICKS, 5);
        String received = STAT.replace("64 7 0", "64 7 1").replace("0 -1", "0 11");
        s.line(received, 20);
        assertTrue(s.read(22).response());
        for (int now = 200; now < 2400; now += 200) {
            s.line(STICKS, now);
            s.line(received, now);
        }
        assertFalse(s.read(2300).response());
        assertNotNull(s.read(2300).channels());
    }

    @Test public void malformedOrUnrelatedReportsDoNotCount() {
        RadioData s = new RadioData();
        for (String bad : List.of("RX 0 2", "RX -1", "ATT 0 33000 0 0", "C 20 2 3", "MODE 12 ANGL* extra",
                "BAT 1 -1 0 0", STAT.replace("64 7", "57 7"), LINK + " ", "C6MON", "0".repeat(225)))
            assertFalse(bad, s.line(bad, 10));
    }

    @Test public void theListenerOnlyChecksProfileAndStartsListeningAfterConfirmation() {
        for (boolean paired : List.of(true, false)) {
            AtomicLong clock = new AtomicLong();
            StringBuilder out = new StringBuilder();
            AtomicReference<MonitorSession.Phase> result = new AtomicReference<>();
            Link link = new Link() {
                String queue = "";
                @Override public void write(byte[] b) {
                    String cmd = new String(b, StandardCharsets.US_ASCII);
                    out.append(cmd);
                    if (cmd.equals("ELRSUID?\n")) queue = paired ? "ELRSUID SET\r\n" : "ELRSUID NONE\n";
                    if (cmd.startsWith("WATCH")) queue = "WATCHING\nLOCK\n" + STICKS + "\n" + LINK + "\nEND 500\n";
                }

                @Override public int read(byte[] b) {
                    clock.incrementAndGet();
                    b[0] = (byte)queue.charAt(0);
                    queue = queue.substring(1);
                    return 1;
                }

                @Override public void close() { out.append("closed"); }
            };
            new MonitorSession(link, clock::get, result::set).run();
            assertEquals(paired ? MonitorSession.Phase.FINISHED : MonitorSession.Phase.UNPAIRED, result.get());
            assertEquals(paired ? "ELRSUID?\nWATCH 600\nclosed" : "ELRSUID?\nclosed", out.toString());
        }
    }
}

package org.espdroid.app.receiver;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeMap;
import org.espdroid.app.demo.DemoReceiver;
import org.espdroid.app.stream.ColorRow;
import org.espdroid.app.stream.Picture;
import org.espdroid.app.stream.RowPacket;
import org.espdroid.app.stream.VideoRow;
import org.junit.Test;

/** Runs whole sessions on a clock that only moves when the session waits for data. */
public final class ReceiverSessionTest implements ReceiverSession.Listener {
    private final Picture picture = new Picture();
    private final List<ReceiverState> states = new ArrayList<>();
    private final TreeMap<Long, Runnable> plan = new TreeMap<>();
    private final StringBuilder keys = new StringBuilder();
    private ReceiverSession session;
    private long now;
    private int ends;
    private boolean closed;
    private IOException error;

    @Override public void changed(ReceiverState state) {
        states.add(state);
    }

    @Override public void ended(IOException reason) {
        ends++;
        error = reason;
    }

    private void pass(long milliseconds) {
        now += milliseconds;
        while (!plan.isEmpty() && plan.firstKey() <= now) plan.pollFirstEntry().getValue().run();
    }

    private void run(Link link) {
        session = new ReceiverSession(new Link() {
            @Override public int read(byte[] buffer) throws IOException {
                return link.read(buffer);
            }

            @Override public void write(byte[] data) throws IOException {
                keys.append(new String(data, StandardCharsets.US_ASCII));
                link.write(data);
            }

            @Override public void close() {
                closed = true;
                link.close();
            }
        }, picture, this, () -> now);
        session.run();
    }

    private ReceiverState last() {
        return states.get(states.size() - 1);
    }

    private Link board(String line) {
        return board((line + "\n").getBytes(StandardCharsets.US_ASCII));
    }

    /** A board that repeats the same bytes and ignores every key. */
    private Link board(byte[] bytes) {
        return new Link() {
            @Override public int read(byte[] buffer) {
                pass(100);
                System.arraycopy(bytes, 0, buffer, 0, bytes.length);
                return bytes.length;
            }

            @Override public void write(byte[] data) {}

            @Override public void close() {}
        };
    }

    @Test public void showsVideoAndTunesTheReceiver() {
        plan.put(8000L, () -> {
            assertEquals(ReceiverState.Phase.SHOWING, last().phase());
            assertEquals("R1", last().channel());
            assertEquals(7.3, last().picturesPerSecond(), .3);
            session.press(ReceiverKey.NEXT_CHANNEL);
        });
        plan.put(9000L, () -> {
            assertEquals("R2", last().channel());
            assertEquals(5695, last().mhz());
            session.press(ReceiverKey.SCAN);
        });
        plan.put(11_000L, () -> assertEquals(ReceiverState.Phase.SCANNING, last().phase()));
        plan.put(14_000L, () -> {
            assertEquals(ReceiverState.Phase.SHOWING, last().phase());
            assertEquals("R4", last().channel());
            assertEquals(List.of(new FoundDrone(Channel.named("R4"), 81), new FoundDrone(Channel.named("R7"), 46)),
                    last().found());
            assertTrue("signal " + last().signal(), last().signal() > 80);
            session.stop();
        });
        run(new DemoReceiver(() -> now, this::pass));
        assertEquals("TRVBcsVR", keys.toString());
        assertEquals(320, new Picture.Reader(picture).takeIfChanged().width());
        assertNull(error);
        assertTrue(closed && ends == 1);
    }

    @Test public void goesStraightToAChannel() {
        plan.put(6000L, () -> session.tune(Channel.named("F3")));
        plan.put(6030L, () -> assertEquals("F3", last().target().name())); /* six keys take about 60 ms */
        plan.put(8000L, () -> {
            assertEquals("F3", last().channel());
            assertNull(last().target());
            session.stop();
        });
        run(new DemoReceiver(() -> now, this::pass));
        assertEquals("TRVB" + "bbbb" + "cc" + "VR", keys.toString());
    }

    @Test public void scansWhileRowsKeepArrivingAndGivesUpWithoutAnEnd() {
        byte[] row = RowPacket.build(new VideoRow(0, 0, 4, 240, false, true, new byte[4]));
        plan.put(1000L, () -> {
            assertEquals(ReceiverState.Phase.SHOWING, last().phase());
            session.press(ReceiverKey.SCAN);
        });
        plan.put(1200L, () -> assertEquals(ReceiverState.Phase.SCANNING, last().phase()));
        plan.put(30_900L, () -> assertEquals(ReceiverState.Phase.SCANNING, last().phase()));
        plan.put(31_200L, () -> {
            assertEquals(ReceiverState.Phase.SHOWING, last().phase());
            session.stop();
        });
        run(board(row));
    }

    @Test public void aNewChannelStartsWithoutTheColorOfTheLastOne() {
        ReceiverSession direct = new ReceiverSession(board(""), picture, this, () -> now);
        direct.line("STATUS channel=R3 freq=5732");
        direct.row(new VideoRow(0, 4, 160, 120, false, true, new byte[160]));
        direct.color(new ColorRow(0, 4, 160, 120, new byte[40]));
        direct.line("STATUS channel=R3 freq=5732");
        assertNotNull(new Picture.Reader(picture).takeIfChanged().tint());
        direct.line("STATUS channel=R4 freq=5769");
        assertNull(new Picture.Reader(picture).takeIfChanged().tint());
    }

    @Test public void neverTouchesAnotherBoard() {
        plan.put(5000L, () -> {
            assertEquals(ReceiverState.Phase.IDENTIFYING, last().phase());
            session.press(ReceiverKey.SCAN);
        });
        plan.put(20_000L, () -> session.stop());
        run(board("READY 1"));
        assertEquals(ReceiverState.Phase.UNKNOWN_BOARD, last().phase());
        assertEquals("", keys.toString());
    }

    @Test public void saysWhenTheFirmwareHasNoVideoOverUsb() {
        plan.put(20_000L, () -> session.stop());
        run(board("HB t_s=5 stage=live"));
        assertEquals(ReceiverState.Phase.NO_USB_VIDEO, last().phase());
        assertEquals("status, four tries for video and three for the signal", "TRVRVVRV", keys.toString());
    }

    @Test public void endsWhenTheCableComesOff() {
        run(new Link() {
            @Override public int read(byte[] buffer) throws IOException {
                throw new IOException("unplugged");
            }

            @Override public void write(byte[] data) {}

            @Override public void close() {}
        });
        assertNotNull(error);
        assertTrue(closed && ends == 1);
    }
}

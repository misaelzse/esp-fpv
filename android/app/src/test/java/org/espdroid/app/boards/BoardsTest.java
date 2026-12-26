package org.espdroid.app.boards;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import org.espdroid.app.demo.DemoControl;
import org.espdroid.app.demo.DemoReceiver;
import org.espdroid.app.receiver.Link;
import org.junit.Test;

public final class BoardsTest {
    private final AtomicLong now = new AtomicLong();
    private final StringBuilder asked = new StringBuilder();

    private Link video() {
        return new DemoReceiver(now::get, now::addAndGet);
    }

    private Link control() {
        return new DemoControl(now::get, now::addAndGet);
    }

    /** A board that always says the same. */
    private Link other(String words, AtomicBoolean closed) {
        return new Link() {
            @Override public int read(byte[] buffer) {
                now.addAndGet(100);
                byte[] bytes = words.getBytes(StandardCharsets.US_ASCII);
                System.arraycopy(bytes, 0, buffer, 0, bytes.length);
                return bytes.length;
            }

            @Override public void write(byte[] data) {
                asked.append(new String(data, StandardCharsets.US_ASCII));
            }

            @Override public void close() {
                closed.set(true);
            }
        };
    }

    @Test public void eachBoardGetsItsPlace() {
        for (boolean videoFirst : new boolean[] {true, false}) {
            Boards boards = Boards.identify(videoFirst ? List.of(video(), control()) : List.of(control(), video()), now::get);
            assertNotNull(boards.video());
            assertNotNull(boards.control());
        }
        assertNull(Boards.identify(List.of(video()), now::get).control());
        assertNull(Boards.identify(List.of(control()), now::get).video());
    }

    @Test public void whatTheBoardSaidIsReadAgain() throws IOException {
        BoardProbe probe = new BoardProbe(video(), now::get);
        assertEquals(BoardKind.VIDEO, probe.identify());
        byte[] small = new byte[7];
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < 30; i++) text.append(new String(small, 0, probe.link().read(small), StandardCharsets.US_ASCII));
        assertTrue(text.toString(), text.toString().contains("STATUS channel=R1"));
    }

    @Test public void anUnknownBoardIsClosedAndGetsNoMoreQuestions() {
        AtomicBoolean closed = new AtomicBoolean();
        assertTrue(Boards.identify(List.of(other("hello\n", closed)), now::get).none());
        assertTrue(closed.get());
        assertEquals("\nT\n", asked.toString());
        assertEquals(BoardProbe.LIMIT_MS, now.get(), 100);
    }

    @Test public void aSecondBoardOfTheSameKindIsClosed() {
        AtomicBoolean closed = new AtomicBoolean();
        Boards boards = Boards.identify(List.of(video(), other("HB t_s=1 stage=live\n", closed)), now::get);
        assertNotNull(boards.video());
        assertNull(boards.control());
        assertTrue(closed.get());
    }
}

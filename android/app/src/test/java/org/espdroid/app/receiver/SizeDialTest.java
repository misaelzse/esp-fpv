package org.espdroid.app.receiver;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public final class SizeDialTest {
    private final SizeDial dial = new SizeDial();

    @Test public void goesForwardStepByStep() {
        dial.select("normal");
        assertEquals(ReceiverKey.NEXT_SIZE, dial.next(0, "auto"));
        assertNull(dial.next(100, "auto"));
        assertEquals(ReceiverKey.NEXT_SIZE, dial.next(200, "fast"));
        assertNull(dial.next(300, "normal"));
        assertNull(dial.next(400, "fast"));
    }

    @Test public void goesBackOverAutomatic() {
        dial.select("fast");
        assertEquals(ReceiverKey.AUTOMATIC_SIZE, dial.next(0, "sharp"));
        assertEquals(ReceiverKey.NEXT_SIZE, dial.next(50, "auto"));
        assertNull(dial.next(100, "fast"));
    }

    @Test public void asksOnceForALostAnswerAndNeverPressesTwice() {
        dial.select("fast");
        assertEquals(ReceiverKey.NEXT_SIZE, dial.next(0, "auto"));
        assertEquals(ReceiverKey.STATUS, dial.next(SizeDial.ASK_MS, "auto"));
        assertNull(dial.next(SizeDial.ASK_MS + 1, "auto"));
        assertNull(dial.next(SizeDial.GIVE_UP_MS, "auto"));
        assertNull(dial.next(SizeDial.GIVE_UP_MS + 1, "fast"));
    }

    @Test public void leavesFirmwareWithoutSizesAlone() {
        dial.select("fast");
        assertNull(dial.next(0, ""));
        assertNull(dial.next(10, "auto"));
    }
}

package org.espdroid.app.receiver;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

public final class VideoSwitchTest {
    private final VideoSwitch video = new VideoSwitch();

    private List<Long> presses(ReceiverText.Video reported, boolean recognized) {
        List<Long> times = new ArrayList<>();
        for (long now = 0; now < 60_000; now += 100) {
            ReceiverKey key = video.next(now, recognized, reported, false);
            if (key != null) {
                assertEquals(ReceiverKey.VIDEO, key);
                times.add(now);
            }
        }
        return times;
    }

    @Test public void neverPressesAKeyOnAnUnknownBoard() {
        assertEquals(List.of(), presses(null, false));
    }

    @Test public void asksAFewTimesAndThenGivesUp() {
        assertEquals(List.of(1500L, 4500L, 7500L, 10_500L), presses(null, true));
        assertTrue(video.ignored(null));
        assertFalse(video.ignored(ReceiverText.Video.OFF));
    }

    @Test public void leavesVideoOnWhenOnlyTheSignalIsMissing() {
        assertEquals(List.of(), presses(ReceiverText.Video.ON, true));
    }

    @Test public void asksForSmallPixelsOnceTheVideoArrives() {
        video.row(1000);
        assertEquals(ReceiverKey.PIXEL_SIZE, video.next(1000, true, null, false));
        assertNull(video.next(1100, true, null, false));
        video.row(1200);
        assertNull(video.next(5000, true, ReceiverText.Video.ON, true));
    }
}

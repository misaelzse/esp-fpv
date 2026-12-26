package org.espdroid.app.control;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import org.junit.Test;

public final class ControlFrameTest {
    private static String line(ControlFrame frame, int sequence) {
        return new String(frame.line(sequence), StandardCharsets.US_ASCII);
    }

    @Test public void theLineIsTheOneTheBoardExpects() {
        assertEquals("B2 00001 1500 1500 1500 1000 0 0\n", line(ControlFrame.REST, 1));
        assertEquals("B2 00042 1500 1500 1500 1000 0 1\n", line(ControlFrame.ARM, 42));
        assertEquals("B2 99999 1700 1300 1700 1193 1 0\n",
                line(ControlFrame.of(new Sticks(1, -1, 1, 1), true), ControlFrame.LAST_SEQUENCE));
    }

    @Test public void sticksAtRestAreARestFrame() {
        assertEquals(ControlFrame.REST, ControlFrame.of(Sticks.REST, false));
    }

    @Test public void noStickLeavesTheLimitsOfTheBoard() {
        double[] values = {-9, -1, -.7, -.01, 0, .01, .3, .9, 1, 9, Double.NaN};
        for (double a : values) {
            for (double b : values) {
                for (boolean horizon : new boolean[] {false, true}) {
                    ControlFrame frame = ControlFrame.of(new Sticks(a, b, a, b), horizon);
                    for (int axis : new int[] {frame.roll(), frame.pitch(), frame.yaw()}) {
                        assertTrue("" + frame, axis >= 1300 && axis <= 1700);
                    }
                    assertTrue("" + frame, frame.throttle() >= 1000 && frame.throttle() <= 1193);
                }
            }
        }
    }

    @Test public void horizonAnswersMoreOnlyAwayFromTheCentre() {
        assertEquals(1571, ControlFrame.of(new Sticks(.5, 0, 0, 0), false).roll(), 1);
        assertEquals(1592, ControlFrame.of(new Sticks(.5, 0, 0, 0), true).roll(), 2);
        assertEquals(1700, ControlFrame.of(new Sticks(1, 0, 0, 0), false).roll());
    }
}

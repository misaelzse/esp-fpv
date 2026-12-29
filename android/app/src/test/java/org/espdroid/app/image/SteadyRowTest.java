package org.espdroid.app.image;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public final class SteadyRowTest {
    /** A small change counts for 77 of 256 parts, more the larger it is, and from 48 greys on completely. */
    private static int expected(int before, int now) {
        int change = now - before;
        int size = Math.abs(change);
        if (size >= 768) return now;
        return before + change * (77 + 179 * size / 768 * size / 768) / 256;
    }

    @Test public void averagesEveryChangeAsDescribed() {
        for (int gray = 0; gray < 256; gray += 17) {
            for (int before = 0; before <= 255 << 4; before++) {
                short[] levels = {(short) before};
                SteadyRow.put(new byte[] {(byte) gray}, levels, 0, true);
                assertEquals(before + " to " + gray, expected(before, gray << 4), levels[0]);
            }
        }
    }

    @Test public void theFirstRowReplacesWhatWasThere() {
        short[] levels = {7, 7, 7};
        SteadyRow.put(new byte[] {(byte) 255, 0}, levels, 1, false);
        assertEquals(7, levels[0]);
        assertEquals(255 << 4, levels[1]);
        assertEquals(0, levels[2]);
    }
}

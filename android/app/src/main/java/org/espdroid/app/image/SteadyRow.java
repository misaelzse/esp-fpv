package org.espdroid.app.image;

/**
 * Averages each pixel with its past to remove noise. A pixel that changes a lot moved, so it takes its new value at
 * once. Levels have four more bits than the greys, because an average of 16 greys has values between them.
 */
public final class SteadyRow {
    private static final int FRACTION = 4;
    private static final int MOVED = 48 << FRACTION;
    private static final int LEAST_NEW = 77;   /* of 256: the part of the new value in a pixel that did not move */

    private SteadyRow() {}

    /** Puts a row of greys into the levels. Without `average` it replaces what was there. */
    public static void put(byte[] gray, short[] levels, int at, boolean average) {
        for (int x = 0; x < gray.length; x++) {
            int now = (gray[x] & 0xff) << FRACTION;
            if (average) {
                int change = now - levels[at + x];
                int size = Math.abs(change);
                if (size < MOVED) {
                    int part = LEAST_NEW + (256 - LEAST_NEW) * size / MOVED * size / MOVED;
                    now = levels[at + x] + change * part / 256;
                }
            }
            levels[at + x] = (short) now;
        }
    }

    public static byte gray(short level) {
        return (byte) (level >> FRACTION);
    }
}

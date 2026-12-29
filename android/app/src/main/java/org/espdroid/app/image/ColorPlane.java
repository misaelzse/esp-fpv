package org.espdroid.app.image;

/**
 * The color of a picture, much coarser than its greys: one byte for a fortieth of the row, with Cb in the high half
 * and Cr in the low one. 8 means no color. Only some rows have it, and the rows between them borrow from the nearest.
 */
public final class ColorPlane {
    /** The bytes of a row, at every width. */
    public static final int CELLS = 40;
    private static final int REACH = 4;             /* rows */
    private static final int FRESH_PICTURES = 12;   /* a third of a second at 35 pictures per second */

    private final byte[] pairs;
    private final long[] putAt;
    private final long freshRows;

    public ColorPlane(int height) {
        pairs = new byte[CELLS * height];
        putAt = new long[height];
        freshRows = (long) FRESH_PICTURES * height;
    }

    /** `clock` counts the grey rows received. Color ages by them, so it needs no other time. It starts at 1. */
    public void put(int row, byte[] values, long clock) {
        System.arraycopy(values, 0, pairs, row * CELLS, CELLS);
        putAt[row] = clock;
    }

    /** A copy of what is still fresh, or null if nothing is. */
    public Tint tint(long clock) {
        int height = putAt.length;
        short[] above = new short[height];
        short[] below = new short[height];
        short nearest = -1;
        for (int row = 0; row < height; row++) {
            if (fresh(row, clock)) nearest = (short) row;
            above[row] = nearest >= 0 && row - nearest <= REACH ? nearest : -1;
        }
        if (nearest < 0) return null;
        nearest = -1;
        for (int row = height - 1; row >= 0; row--) {
            if (fresh(row, clock)) nearest = (short) row;
            below[row] = nearest >= 0 && nearest - row <= REACH ? nearest : above[row];
            if (above[row] < 0) above[row] = below[row];
        }
        return new Tint(pairs.clone(), above, below);
    }

    private boolean fresh(int row, long clock) {
        return putAt[row] > 0 && clock - putAt[row] < freshRows;
    }
}

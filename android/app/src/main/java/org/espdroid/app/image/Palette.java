package org.espdroid.app.image;

/** The colors that stand for the greys of the picture, from black to white. */
public enum Palette {
    GRAY(0x000000, 0xffffff),
    /** From dark blue through red and yellow, which makes small differences easier to see. */
    HEAT(0x05051a, 0x3b0f70, 0xb5367a, 0xfb8861, 0xfcfdbf),
    /** Green only, which tires the eyes less in the dark. */
    NIGHT(0x000000, 0x0c4a16, 0x35c14b, 0xd9ffd9);

    private static final int OPAQUE = 0xff000000;

    private final int[] table = new int[256];

    Palette(int... stops) {
        for (int gray = 0; gray < 256; gray++) {
            float place = gray / 255f * (stops.length - 1);
            int stop = Math.min((int) place, stops.length - 2);
            table[gray] = OPAQUE | mix(stops[stop], stops[stop + 1], place - stop);
        }
    }

    private static int mix(int from, int to, float part) {
        int color = 0;
        for (int shift = 16; shift >= 0; shift -= 8) {
            int a = from >> shift & 0xff;
            int b = to >> shift & 0xff;
            color |= Math.round(a + (b - a) * part) << shift;
        }
        return color;
    }

    /** ARGB. The grey goes from 0 to 255. */
    int color(int gray) {
        return table[gray];
    }
}

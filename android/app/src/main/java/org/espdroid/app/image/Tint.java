package org.espdroid.app.image;

/** Adds the received color to a grey picture. For each row it knows the colored rows above and below, or -1. */
public record Tint(byte[] pairs, short[] above, short[] below) {
    private static final int CELLS = ColorPlane.CELLS;
    private static final int MIX = 256;
    /* What one step of Cb or Cr adds to a color, as a number with 16 binary places. Mixing two rows gives 256 parts. */
    private static final double STEP = 65536 * 255 / 16. / MIX;
    private static final int RED_CR = (int) Math.round(1.402 * STEP);
    private static final int GREEN_CB = (int) Math.round(-.344136 * STEP);
    private static final int GREEN_CR = (int) Math.round(-.714136 * STEP);
    private static final int BLUE_CB = (int) Math.round(1.772 * STEP);
    private static final int HALF = 1 << 15;
    /** The last step of four bits at each end. */
    private static final int EDGE = 17;

    /** `grays` are the received ones and `colors` the same after the contrast. A row has a multiple of 40 pixels. */
    public void apply(byte[] grays, int[] colors) {
        int width = colors.length / above.length;
        int span = width / CELLS;
        int[] red = new int[CELLS];
        int[] green = new int[CELLS];
        int[] blue = new int[CELLS];
        for (int row = 0; row < above.length; row++) {
            if (above[row] < 0) continue;
            mixRows(row, red, green, blue);
            int at = row * width;
            /* A cell is centered on its pixels, an even number. From one center to the next the color changes evenly.
               Half a cell at each end of the row has a center on one side only. */
            for (int cell = -1; cell < CELLS; cell++) {
                int from = Math.max(cell, 0);
                int to = Math.min(cell + 1, CELLS - 1);
                int redStep = (red[to] - red[from]) / span;
                int greenStep = (green[to] - green[from]) / span;
                int blueStep = (blue[to] - blue[from]) / span;
                int r = red[from] + (redStep >> 1);
                int g = green[from] + (greenStep >> 1);
                int b = blue[from] + (blueStep >> 1);
                for (int end = at + (from == to ? span / 2 : span); at < end; at++) {
                    int gray = colors[at] & 0xff;
                    int received = grays[at] & 0xff;
                    int part = Math.min(EDGE, Math.min(received, 255 - received));
                    colors[at] = 0xff000000 | clamp(gray + faded(r, part)) << 16 | clamp(gray + faded(g, part)) << 8
                            | clamp(gray + faded(b, part));
                    r += redStep;
                    g += greenStep;
                    b += blueStep;
                }
            }
        }
    }

    private void mixRows(int row, int[] red, int[] green, int[] blue) {
        int upper = above[row];
        int lower = below[row];
        int part = lower > upper ? Math.round((float) MIX * (row - upper) / (lower - upper)) : 0;
        for (int cell = 0; cell < CELLS; cell++) {
            int first = pairs[upper * CELLS + cell] & 0xff;
            int second = pairs[lower * CELLS + cell] & 0xff;
            int cb = (first >> 4) * (MIX - part) + (second >> 4) * part - 8 * MIX;
            int cr = (first & 15) * (MIX - part) + (second & 15) * part - 8 * MIX;
            red[cell] = cr * RED_CR + HALF;
            green[cell] = cb * GREEN_CB + cr * GREEN_CR + HALF;
            blue[cell] = cb * BLUE_CB + HALF;
        }
    }

    /** Text over the video and its outline share a cell with the pixels beside them, so black and white take no color. */
    private static int faded(int value, int part) {
        return part == EDGE ? value >> 16 : ((value - HALF) / EDGE * part + HALF) >> 16;
    }

    private static int clamp(int value) {
        return Math.max(0, Math.min(255, value));
    }
}

package org.espdroid.app.image;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.Random;
import org.junit.Test;

public final class TintTest {
    private static final int HEIGHT = 12;

    /** The description of the format, written with fractions. */
    private static double difference(byte[] pairs, int row, double cell, int shift) {
        int left = (int) cell;
        int right = Math.min(39, left + 1);
        double first = (pairs[row * 40 + left] >> shift & 15) - 8;
        double second = (pairs[row * 40 + right] >> shift & 15) - 8;
        return (first + (second - first) * (cell - left)) * 255 / 16;
    }

    @Test public void equalsTheDescriptionWithinOneStep() {
        for (int span : new int[] {4, 6, 8}) equalsTheDescription(span);
    }

    private static void equalsTheDescription(int span) {
        int width = 40 * span;
        Random random = new Random(3);
        ColorPlane plane = new ColorPlane(HEIGHT);
        byte[] pairs = new byte[HEIGHT * 40];
        random.nextBytes(pairs);
        for (int row : new int[] {1, 4, 8}) plane.put(row, java.util.Arrays.copyOfRange(pairs, 40 * row, 40 * row + 40), 1);
        int[] colors = new int[width * HEIGHT];
        int[] grays = new int[colors.length];
        byte[] received = new byte[colors.length];
        random.nextBytes(received);
        for (int i = 0; i < colors.length; i++) colors[i] = 0xff000000 | (grays[i] = random.nextInt(256)) * 0x010101;
        plane.tint(2).apply(received, colors);
        int[][] around = {{1, 1}, {1, 1}, {1, 4}, {1, 4}, {4, 4}, {4, 8}, {4, 8}, {4, 8}, {8, 8}, {8, 8}, {8, 8}, {8, 8}};
        for (int i = 0; i < colors.length; i++) {
            int row = i / width;
            int above = around[row][0];
            int below = around[row][1];
            double part = above == below ? 0 : (row - above) / (double) (below - above);
            double cell = Math.max(0, Math.min(39, (i % width - (span - 1) / 2.) / span));
            int level = received[i] & 0xff;
            double gain = Math.min(1, Math.min(level, 255 - level) / 17.);
            double cb = gain * (difference(pairs, above, cell, 4) * (1 - part) + difference(pairs, below, cell, 4) * part);
            double cr = gain * (difference(pairs, above, cell, 0) * (1 - part) + difference(pairs, below, cell, 0) * part);
            double[] expected = {grays[i] + 1.402 * cr, grays[i] - .344136 * cb - .714136 * cr, grays[i] + 1.772 * cb};
            for (int k = 0; k < 3; k++) {
                assertEquals("pixel " + i + " of " + width, Math.max(0, Math.min(255, expected[k])), colors[i] >> 16 - 8 * k & 0xff, 2);
            }
        }
    }

    @Test public void neutralColorChangesNothing() {
        ColorPlane plane = new ColorPlane(1);
        byte[] neutral = new byte[40];
        java.util.Arrays.fill(neutral, (byte) 0x88);
        plane.put(0, neutral, 1);
        int[] colors = new int[160];
        for (int i = 0; i < 160; i++) colors[i] = 0xff000000 | i * 0x010101;
        int[] before = colors.clone();
        plane.tint(1).apply(evenly(100), colors);
        assertArrayEquals(before, colors);
    }

    @Test public void textInBlackAndWhiteTakesNoColor() {
        ColorPlane plane = new ColorPlane(1);
        byte[] strong = new byte[40];
        java.util.Arrays.fill(strong, (byte) 0x1f);
        plane.put(0, strong, 1);
        for (int level : new int[] {0, 255}) {
            int[] colors = new int[160];
            java.util.Arrays.fill(colors, 0xff000000 | level * 0x010101);
            int[] before = colors.clone();
            plane.tint(1).apply(evenly(level), colors);
            assertArrayEquals(before, colors);
        }
    }

    private static byte[] evenly(int level) {
        byte[] grays = new byte[160];
        java.util.Arrays.fill(grays, (byte) level);
        return grays;
    }

    @Test public void nothingFreshMeansNoTint() {
        ColorPlane plane = new ColorPlane(2);
        assertNull(plane.tint(1));
        plane.put(0, new byte[40], 1);
        assertNull(plane.tint(1 + 12 * 2));
    }
}

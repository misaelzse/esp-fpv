package org.espdroid.app.image;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.Random;
import org.junit.Test;

public final class TonerTest {
    private static final Look PLAIN = new Look(Palette.GRAY, false, false);
    private static final Look CONTRAST = new Look(Palette.GRAY, true, false);

    private static int[] paint(Toner toner, Look look, int... gray) {
        byte[] pixels = new byte[gray.length];
        for (int i = 0; i < gray.length; i++) pixels[i] = (byte) gray[i];
        int[] colors = new int[gray.length];
        toner.paint(pixels, look, colors);
        return colors;
    }

    @Test public void plainLookChangesNothing() {
        assertArrayEquals(new int[] {0xff000000, 0xff808080, 0xffffffff}, paint(new Toner(), PLAIN, 0, 128, 255));
    }

    @Test public void contrastUsesTheWholeRange() {
        assertArrayEquals(new int[] {0xff000000, 0xff808080, 0xffffffff}, paint(new Toner(), CONTRAST, 60, 120, 180));
    }

    @Test public void contrastDoesNotBlowUpAnEmptyPicture() {
        int[] colors = paint(new Toner(), CONTRAST, 100, 104);
        assertEquals(12, (colors[1] & 0xff) - (colors[0] & 0xff));
        assertEquals(96, colors[0] & 0xff, 6);
        assertArrayEquals(new int[] {0xffc8c8c8, 0xffc8c8c8}, paint(new Toner(), CONTRAST, 200, 200));
    }

    @Test public void contrastChangesSlowly() {
        Toner toner = new Toner();
        paint(toner, CONTRAST, 0, 255);
        int[] colors = paint(toner, CONTRAST, 100, 200);
        assertTrue((colors[0] & 0xff) > 85 && (colors[1] & 0xff) < 215);
    }

    @Test public void palettesGoFromDarkToBright() {
        for (Palette palette : Palette.values()) {
            int before = -1;
            for (int gray = 0; gray < 256; gray++) {
                int color = palette.color(gray);
                int brightness = 3 * (color >> 16 & 0xff) + 6 * (color >> 8 & 0xff) + (color & 0xff);
                assertTrue(palette + " at " + gray, brightness >= before);
                before = brightness;
            }
        }
    }

    @Test public void steadyRowHalvesTheNoise() {
        Random random = new Random(1);
        short[] levels = new short[2000];
        double before = 0;
        double after = 0;
        for (int picture = 0; picture < 20; picture++) {
            byte[] noisy = new byte[levels.length];
            for (int x = 0; x < noisy.length; x++) {
                double level = 120 + 9 * random.nextGaussian();
                noisy[x] = (byte) (Math.round(level / 17) * 17); /* 16 greys, as the board sends them */
            }
            SteadyRow.put(noisy, levels, 0, picture > 0);
            if (picture < 10) continue;
            for (int x = 0; x < noisy.length; x++) {
                before += Math.pow((noisy[x] & 0xff) - 120, 2);
                after += Math.pow((SteadyRow.gray(levels[x]) & 0xff) - 120, 2);
            }
        }
        assertTrue("from " + Math.sqrt(before) + " to " + Math.sqrt(after), Math.sqrt(after) < .6 * Math.sqrt(before));
    }
}

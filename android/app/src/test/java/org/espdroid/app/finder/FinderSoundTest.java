package org.espdroid.app.finder;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class FinderSoundTest {
    /** Counts the beeps in 10 seconds by the silences between them. */
    private static int beeps(int strength) {
        FinderSound sound = new FinderSound();
        short[] piece = new short[FinderSound.RATE / 50];
        int beeps = 0;
        int silent = 1000;
        for (int i = 0; i < 500; i++) {
            sound.next(piece, strength);
            for (short sample : piece) {
                if (Math.abs(sample) < 200) {
                    silent++;
                } else {
                    if (silent > FinderSound.RATE / 40) beeps++;
                    silent = 0;
                }
            }
        }
        return beeps;
    }

    @Test public void beepsFasterAsTheDroneGetsNearer() {
        assertEquals(0, beeps(-1));
        int far = beeps(0);
        int middle = beeps(50);
        int near = beeps(100);
        assertTrue(far + " " + middle + " " + near, far >= 6 && far <= 7 && middle > 2 * far && near > 2 * middle);
    }
}

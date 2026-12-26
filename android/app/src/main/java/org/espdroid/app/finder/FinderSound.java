package org.espdroid.app.finder;

import java.util.Arrays;

/** Beeps that get faster and higher as the signal gets stronger, to walk towards a lost drone. */
final class FinderSound {
    static final int RATE = 22_050;
    private static final double SECONDS_FAR = 1.6;
    private static final double SECONDS_NEAR = .11;
    private static final double SECONDS_ON = .06;
    private static final double HERTZ_FAR = 440;
    private static final double HERTZ_NEAR = 1760;
    private static final int VOLUME = 14_000;

    private double inBeep;   /* seconds since the start of the current beep */
    private double angle;

    /** Fills the buffer with what follows. An unknown strength, below 0, is silent. */
    void next(short[] samples, int strength) {
        if (strength < 0) {
            Arrays.fill(samples, (short) 0);
            inBeep = 0;
            return;
        }
        double near = strength / 100.;
        double period = secondsBetweenBeeps(strength);
        double turn = 2 * Math.PI * HERTZ_FAR * Math.pow(HERTZ_NEAR / HERTZ_FAR, near) / RATE;
        for (int i = 0; i < samples.length; i++) {
            double volume = inBeep < SECONDS_ON ? Math.sin(Math.PI * inBeep / SECONDS_ON) : 0; /* no clicks */
            samples[i] = (short) (VOLUME * volume * Math.sin(angle));
            angle = (angle + turn) % (2 * Math.PI);
            inBeep += 1. / RATE;
            if (inBeep >= period) inBeep = 0;
        }
    }

    static double secondsBetweenBeeps(int strength) {
        return SECONDS_FAR * Math.pow(SECONDS_NEAR / SECONDS_FAR, strength / 100.);
    }
}

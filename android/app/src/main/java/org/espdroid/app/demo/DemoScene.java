package org.espdroid.app.demo;

/** A moving test picture: a horizon that tilts, a grid on the ground and a scale of greys. */
final class DemoScene {
    private static final double TILT = 0.25;       /* radians to each side */
    private static final double TILT_PERIOD = 6;   /* seconds */
    private static final double SPEED = 3;         /* grid lines per second */
    private static final int GREYS = 8;

    private DemoScene() {}

    /** Coordinates go from 0 to 1. */
    static byte gray(double x, double y, double seconds) {
        if (y > .92) return (byte) ((int) (x * GREYS) * 255 / (GREYS - 1));
        double angle = TILT * Math.sin(2 * Math.PI * seconds / TILT_PERIOD);
        double right = (x - .5) * 4 / 3;
        double down = y - .5;
        double below = down * Math.cos(angle) - right * Math.sin(angle);
        double along = right * Math.cos(angle) + down * Math.sin(angle);
        if (Math.hypot(right, down) < .012) return (byte) 255;
        if (below < 0) return (byte) (int) (200 + 90 * Math.max(below, -.6));
        double distance = .12 / (below + .01);
        boolean line = near(distance + seconds * SPEED, .08 * distance) || near(along * distance * 8, .05 * distance);
        return (byte) (line ? 225 : 55 + (int) (90 * below));
    }

    private static boolean near(double value, double tolerance) {
        return Math.abs(value - Math.rint(value)) < Math.min(tolerance, .3) / 2;
    }
}

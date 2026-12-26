package org.espdroid.app.control;

import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** One command for the board, in microseconds. The board ends the session if a value is out of these limits. */
record ControlFrame(int roll, int pitch, int yaw, int throttle, boolean horizon, boolean arm) {
    static final ControlFrame REST = new ControlFrame(1500, 1500, 1500, 1000, false, false);
    static final ControlFrame ARM = new ControlFrame(1500, 1500, 1500, 1000, false, true);
    static final int LAST_SEQUENCE = 99_999;
    private static final int TRAVEL = 200;
    private static final int THROTTLE_TRAVEL = 193;

    static ControlFrame of(Sticks sticks, boolean horizon) {
        return new ControlFrame(axis(curve(sticks.roll(), horizon)), axis(curve(sticks.pitch(), horizon)),
                axis(sticks.yaw()), 1000 + (int) Math.round(THROTTLE_TRAVEL * sticks.throttle()), horizon, false);
    }

    private static int axis(double value) {
        return 1500 + (int) Math.round(TRAVEL * value);
    }

    /** Soft around the centre. In Horizon the outer part of the stick answers in full. */
    private static double curve(double x, boolean horizon) {
        double soft = x * (.6 + .4 * x * x);
        if (!horizon) return soft;
        double out = Math.min(Math.abs(x) / .75, 1);
        return soft + (x - soft) * out * out * (3 - 2 * out);
    }

    byte[] line(int sequence) {
        return String.format(Locale.ROOT, "B2 %05d %d %d %d %d %d %d\n", sequence, roll, pitch, yaw, throttle,
                horizon ? 1 : 0, arm ? 1 : 0).getBytes(StandardCharsets.US_ASCII);
    }
}

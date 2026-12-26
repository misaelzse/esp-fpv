package org.espdroid.app.control;

/** Where the thumbs are: -1 to 1, and 0 to 1 for the throttle. */
public record Sticks(double roll, double pitch, double yaw, double throttle) {
    public static final Sticks REST = new Sticks(0, 0, 0, 0);

    public Sticks {
        roll = within(roll, -1);
        pitch = within(pitch, -1);
        yaw = within(yaw, -1);
        throttle = within(throttle, 0);
    }

    private static double within(double value, double least) {
        return Double.isNaN(value) ? 0 : Math.max(least, Math.min(1, value));
    }
}

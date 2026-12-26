package org.espdroid.app.control;

/** What the drone itself reports over the radio. Never deduced from the commands that were sent. */
public record DroneReading(boolean connected, int linkQuality, int signalDbm, Status status, String mode,
                           Battery battery, Attitude attitude) {
    /** Betaflight's own word on arming. UNKNOWN without a recent report. */
    public enum Status { UNKNOWN, READY, BLOCKED, WAITING_FOR_GPS, ARMED, FAILSAFE }

    /** The cells are 0 if the drone does not say. */
    public record Battery(double volts, double amps, int cells) {}

    /** In degrees. */
    public record Attitude(double roll, double pitch, double yaw) {}

    /** The mode is empty, and the battery and the attitude are null, without a recent report of each. */
    public static final DroneReading NONE = new DroneReading(false, 0, 0, Status.UNKNOWN, "", null, null);
}

package org.espdroid.app.control;

/** What the screen shows of a control session. */
public record ControlState(Phase phase, DroneReading drone, ArmBlock armBlock, Arm arm, boolean horizon) {
    public enum Phase { CONNECTING, SEARCHING, CONTROLLING }

    /** HOLDING while the board waits for the press to last long enough, and ON while it asks the drone to arm. */
    public enum Arm { OFF, HOLDING, ON }
}

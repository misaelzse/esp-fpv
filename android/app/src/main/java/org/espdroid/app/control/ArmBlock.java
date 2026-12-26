package org.espdroid.app.control;

/** What is missing to arm. The most basic one comes first. */
public enum ArmBlock {
    NONE,
    NO_LINK,
    WEAK_LINK,
    FAILSAFE,
    /** The drone has not said whether it is armed. */
    NO_STATUS,
    DRONE_REFUSES,
    WAITING_FOR_GPS,
    NOT_IN_ANGLE,
    NO_VOLTAGE,
    WRONG_VOLTAGE,
    STICKS_NOT_AT_REST,
    /** Every press allows one attempt. */
    RELEASE_FIRST,
    WAITING_FOR_DISARM,
    /** A short rest after each attempt. */
    SETTLING
}

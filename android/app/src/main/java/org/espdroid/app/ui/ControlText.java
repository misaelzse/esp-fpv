package org.espdroid.app.ui;

import android.content.res.Resources;
import org.espdroid.app.R;
import org.espdroid.app.control.ArmBlock;
import org.espdroid.app.control.ControlEnd;
import org.espdroid.app.control.ControlState;
import org.espdroid.app.control.DroneReading;

/** The words for what the drone reports and for what is missing to arm it. */
final class ControlText {
    private ControlText() {}

    static String reading(Resources text, DroneReading drone) {
        if (!drone.connected()) return text.getString(R.string.drone_absent);
        String battery = drone.battery() == null ? text.getString(R.string.signal_missing)
                : text.getString(R.string.drone_battery, drone.battery().volts());
        String mode = switch (drone.mode()) {
            case "" -> text.getString(R.string.signal_missing);
            case "ANGL" -> text.getString(R.string.mode_angle);
            case "HOR" -> text.getString(R.string.mode_horizon);
            default -> drone.mode();
        };
        return text.getString(R.string.drone_reading, drone.linkQuality(), battery, mode);
    }

    static int status(DroneReading.Status status) {
        return switch (status) {
            case UNKNOWN -> R.string.drone_unknown;
            case READY -> R.string.drone_disarmed;
            case BLOCKED -> R.string.drone_blocked;
            case WAITING_FOR_GPS -> R.string.drone_gps;
            case ARMED -> R.string.drone_armed;
            case FAILSAFE -> R.string.drone_failsafe;
        };
    }

    static int hint(ControlState state) {
        if (state.phase() == ControlState.Phase.CONNECTING) return R.string.control_connecting;
        if (state.phase() == ControlState.Phase.SEARCHING) return R.string.control_searching;
        return switch (state.arm()) {
            case HOLDING -> R.string.arm_holding;
            case ON -> R.string.arm_on;
            case OFF -> block(state.armBlock());
        };
    }

    private static int block(ArmBlock block) {
        return switch (block) {
            case NONE -> R.string.arm_ready;
            case NO_LINK -> R.string.arm_no_link;
            case WEAK_LINK -> R.string.arm_weak_link;
            case FAILSAFE -> R.string.arm_failsafe;
            case NO_STATUS -> R.string.arm_no_status;
            case DRONE_REFUSES -> R.string.arm_drone_refuses;
            case WAITING_FOR_GPS -> R.string.arm_gps;
            case NOT_IN_ANGLE -> R.string.arm_not_in_angle;
            case NO_VOLTAGE -> R.string.arm_no_voltage;
            case WRONG_VOLTAGE -> R.string.arm_wrong_voltage;
            case STICKS_NOT_AT_REST -> R.string.arm_sticks;
            case RELEASE_FIRST -> R.string.arm_release;
            case WAITING_FOR_DISARM -> R.string.arm_wait_disarm;
            case SETTLING -> R.string.arm_settling;
        };
    }

    /** 0 if the person ended it. */
    static int end(ControlEnd end) {
        return switch (end) {
            case STOPPED -> 0;
            case WRONG_FIRMWARE -> R.string.end_wrong_firmware;
            case NOT_PAIRED -> R.string.end_not_paired;
            case DRONE_NOT_FOUND -> R.string.end_not_found;
            case ENDED_BY_BOARD -> R.string.end_by_board;
            case SCREEN_STALLED -> R.string.end_stalled;
            case ARMED_UNEXPECTEDLY -> R.string.end_armed;
            case CONNECTION_LOST -> R.string.end_connection;
        };
    }
}

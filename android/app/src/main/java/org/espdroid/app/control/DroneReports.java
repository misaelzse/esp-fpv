package org.espdroid.app.control;

import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.espdroid.app.control.DroneReading.Attitude;
import org.espdroid.app.control.DroneReading.Battery;
import org.espdroid.app.control.DroneReading.Status;

/** Collects the telemetry lines of the board. Each value expires, so that an old one never looks current. */
final class DroneReports {
    private static final long LINK_MS = 1660;
    private static final long ANSWER_MS = 1200;
    private static final long MODE_MS = 1600;
    private static final long BATTERY_MS = 2400;
    private static final long ATTITUDE_MS = 1200;
    private static final long ANSWER_TO_ARM_MS = 350;
    private static final int QUALITY_TO_ARM = 60;
    private static final Pattern MODE = Pattern.compile("BF (ANGL|HOR|ACRO|AIR|RTH|PASS|POSH|ALTH|CHIR)([!?*]?)");
    private static final Pattern NUMBERS = Pattern.compile("(B[LRBVIS])((?: -?\\d{1,10})+)");
    private static final long NEVER = Long.MIN_VALUE / 2;

    private long linkAt = NEVER;
    private long answerAt = NEVER;
    private long modeAt = NEVER;
    private long batteryAt = NEVER;
    private long attitudeAt = NEVER;
    private long frames;
    private int quality;
    private int dbm;
    private Status status = Status.UNKNOWN;
    private String mode = "";
    private Battery battery;
    private Attitude attitude;

    void line(String line, long now) {
        if (line.equals("BF !FS!")) {
            mode("", Status.FAILSAFE, now);
            return;
        }
        Matcher m = MODE.matcher(line);
        if (m.matches()) {
            /* Betaflight marks only disarmed modes. */
            mode(m.group(1), switch (m.group(2)) {
                case "*" -> Status.READY;
                case "!" -> Status.BLOCKED;
                case "?" -> Status.WAITING_FOR_GPS;
                default -> Status.ARMED;
            }, now);
            return;
        }
        Matcher n = NUMBERS.matcher(line);
        if (!n.matches()) return;
        String[] words = n.group(2).trim().split(" ");
        long[] v = new long[words.length];
        for (int i = 0; i < v.length; i++) v[i] = Long.parseLong(words[i]);
        numbers(n.group(1), v, now);
    }

    private void mode(String name, Status next, long now) {
        mode = name;
        status = next;
        modeAt = now;
    }

    private void numbers(String kind, long[] v, long now) {
        switch (kind) {
            case "BL" -> { /* frames, both antennas, quality, noise, and 1 for the drone's own model */
                if (v.length != 6 || v[0] <= frames || v[1] <= 0 || v[1] > 127 || v[3] < 0 || v[3] > 100 || v[5] != 1) {
                    return;
                }
                frames = v[0];
                dbm = (int) -v[1];
                quality = (int) v[3];
                linkAt = answerAt = now;
            }
            case "BR" -> {
                if (v.length != 1 || linkAt == NEVER || v[0] <= frames) return;
                frames = v[0];
                answerAt = now;
            }
            case "BB" -> {
                if (v.length != 4) return;
                battery = new Battery(v[0] / 10., v[1] / 10., 0);
                batteryAt = now;
            }
            case "BV" -> {
                if (v.length != 4) return;
                battery = new Battery(v[1] / 100., v[2] / 100., (int) v[0]);
                batteryAt = now;
            }
            case "BI" -> {
                if (v.length != 3) return;
                attitude = new Attitude(degrees(v[0]), degrees(v[1]), degrees(v[2]));
                attitudeAt = now;
            }
            default -> { /* BS: reasons not to arm. It can only take a permission away. */
                if (v.length == 2 && v[1] != 0 && status == Status.READY) status = Status.BLOCKED;
            }
        }
    }

    private static double degrees(long radians1e4) {
        return Math.round(Math.toDegrees(radians1e4 / 1e4) * 10) / 10.;
    }

    DroneReading read(long now) {
        if (now - linkAt >= LINK_MS || now - answerAt >= ANSWER_MS) return DroneReading.NONE;
        boolean known = now - modeAt < MODE_MS;
        return new DroneReading(true, quality, dbm, known ? status : Status.UNKNOWN, known ? mode : "",
                now - batteryAt < BATTERY_MS ? battery : null, now - attitudeAt < ATTITUDE_MS ? attitude : null);
    }

    /** The checks of the phone, apart from those of the board. Both have to agree. */
    /** Require actual matching telemetry from this transmitter, never from the passive monitor. */
    boolean hasFreshReturn(long now) {
        return read(now).connected() && quality > 0 && now >= answerAt && now - answerAt < ANSWER_TO_ARM_MS;
    }

    ArmBlock block(long now, boolean arming) {
        DroneReading drone = read(now);
        if (!drone.connected() || now - answerAt >= ANSWER_TO_ARM_MS) return ArmBlock.NO_LINK;
        if (drone.linkQuality() < QUALITY_TO_ARM) return ArmBlock.WEAK_LINK;
        ArmBlock own = switch (drone.status()) {
            case UNKNOWN -> ArmBlock.NO_STATUS;
            case FAILSAFE -> ArmBlock.FAILSAFE;
            case BLOCKED -> ArmBlock.DRONE_REFUSES;
            case WAITING_FOR_GPS -> ArmBlock.WAITING_FOR_GPS;
            case ARMED -> arming ? ArmBlock.NONE : ArmBlock.WAITING_FOR_DISARM;
            case READY -> ArmBlock.NONE;
        };
        if (own != ArmBlock.NONE) return own;
        if (!drone.mode().equals("ANGL")) return ArmBlock.NOT_IN_ANGLE;
        if (drone.battery() == null) return ArmBlock.NO_VOLTAGE;
        double volts = drone.battery().volts();
        int cells = drone.battery().cells();
        boolean usbOnly = volts <= .5 && cells == 0;
        boolean oneCell = volts >= 3.5 && volts <= 4.4 && cells <= 1;
        return usbOnly || oneCell ? ArmBlock.NONE : ArmBlock.WRONG_VOLTAGE;
    }
}

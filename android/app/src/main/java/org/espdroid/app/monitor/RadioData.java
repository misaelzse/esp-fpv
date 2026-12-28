package org.espdroid.app.monitor;

import java.util.regex.Pattern;

/** A passive observer never supplies the arming checks of a control session.
 * The timestamps belong to each measurement, not to the last stick movement. */
public final class RadioData {
    private static final long NEVER = Long.MIN_VALUE / 2;
    private static final Pattern MODE = Pattern.compile("[A-Z!*?]{1,8}");
    private static final Pattern NUMBER = Pattern.compile("-?[0-9]{1,12}");
    private long lastRc = NEVER, lastRx = NEVER, lastLink = NEVER, lastMode = NEVER, lastBat = NEVER;
    private long lastStat = -1, lastStamp = -1;
    private long readings, replies, crsf;
    private int ratio, quality;
    private int[] channels;
    private String mode;
    private int centivolts;
    private boolean match;

    /** Ages are milliseconds. Negative values mean no recent measurement. */
    public record Reading(int[] channels, boolean response, int quality, boolean mismatch,
                          String mode, long modeAge, int centivolts, long batteryAge,
                          int ratio, long readings, long replies, long crsf) {}

    private long expiry() { return Math.max(1700, 24 * ratio); }

    private void clearFlight() { lastMode = lastBat = NEVER; }

    private void clearReturn() {
        lastRx = lastLink = NEVER;
        clearFlight();
    }

    private void clear() {
        lastRc = NEVER;
        clearReturn();
        lastStat = lastStamp = -1;
        ratio = 0;
        channels = null;
    }

    private boolean returned(long at, long stamp) {
        if (stamp <= lastStamp) return false;
        if (at - lastRx >= expiry()) clearReturn();
        lastStamp = stamp;
        lastRx = at;
        return true;
    }

    private boolean stats(long[] v, long now) {
        if (v.length != 17) return false;
        for (int i = 1; i <= 13; i++) if (v[i] < 0) return false;
        if (v[2] > v[1] || v[5] > v[1] || v[8] > v[1] || v[9] > v[8]
                || v[10] > v[9] || v[11] > v[9] || v[15] < -1 || v[16] < -1
                || v[7] > 128 || (v[7] & (v[7] - 1)) != 0) return false;
        if (v[0] < lastStat || v[15] < 0) clear();
        // Older firmware counts fragments without printing RX lines.
        if (v[15] >= 0 && v[16] >= 0 && v[9] > replies && v[0] - v[16] > lastStamp + 1)
            returned(now - v[16], v[0] - v[16]);
        readings = v[5];
        ratio = (int) v[7];
        replies = v[9];
        crsf = v[11];
        lastStat = v[0];
        if (ratio == 1) clearReturn();
        return true;
    }

    /** Accept only complete, bounded C6MON v1 reports. */
    public synchronized boolean line(String text, long now) {
        if (text.length() > 224) return false;
        if (text.equals("LOST") || text.equals("LOCK")) {
            clear();
            return true;
        }
        String[] a = text.split(" ", -1);
        if (a.length < 2 || a.length > 18) return false;
        long[] v = new long[a.length - 1];
        boolean isMode = a[0].equals("MODE");
        for (int i = 0; i < (isMode ? 1 : v.length); i++) {
            if (!NUMBER.matcher(a[i + 1]).matches()) return false;
            v[i] = Long.parseLong(a[i + 1]);
        }
        if (v[0] < 0) return false;
        switch (a[0]) {
            case "STAT": return stats(v, now);
            case "C":
                if (v.length != 10) return false;
                int[] next = new int[9];
                for (int i = 0; i < next.length; i++) {
                    long n = v[i + 1];
                    if (!(i >= 5 && n == 0) && (n < 750 || n > 2250)) return false;
                    next[i] = (int) n;
                }
                if (lastRc != NEVER && now - lastRc >= 450) clear();
                lastRc = now;
                channels = next;
                return true;
            case "LINK":
                if (v.length != 6 || v[1] < 0 || v[1] > 100 || v[2] < 0 || v[2] > 127 || v[3] < 0
                        || v[3] > 127 || v[2] + v[3] == 0 || Math.abs(v[4]) > 128
                        || v[5] < 0 || v[5] > 1 || !returned(now, v[0])) return false;
                quality = (int) v[1];
                lastLink = now;
                match = v[5] == 1;
                if (!match) clearFlight();
                return true;
            case "MODE":
                if (a.length != 3 || !MODE.matcher(a[2]).matches() || !returned(now, v[0])) return false;
                if (lastLink == NEVER || match) {
                    mode = a[2];
                    lastMode = now;
                }
                return true;
            case "BAT":
                if (v.length != 4 || v[1] < 0 || v[1] > 655350 || !returned(now, v[0])) return false;
                if (lastLink == NEVER || match) {
                    centivolts = (int) v[1];
                    lastBat = now;
                }
                return true;
            case "RX": return v.length == 1 && returned(now, v[0]);
            case "ATT":
                if (v.length != 4) return false;
                for (int i = 1; i < 4; i++) if (v[i] < -32768 || v[i] > 32767) return false;
                return returned(now, v[0]);
            default: return false;
        }
    }

    public synchronized Reading read(long now) {
        boolean rc = now - lastRc < 450;
        boolean rx = rc && now - lastRx < expiry();
        boolean link = rx && now - lastLink < Math.max(2200, 40 * ratio);
        int life = Math.min(24000, Math.max(8000, 256 * ratio));
        boolean flight = rx && now - lastMode < life;
        boolean power = rx && now - lastBat < life;
        return new Reading(rc ? channels.clone() : null, rx, link ? quality : -1, link && !match,
                flight ? mode : "", flight ? now - lastMode : -1, power ? centivolts : -1,
                power ? now - lastBat : -1, rc ? ratio : 0, readings, replies, crsf);
    }
}

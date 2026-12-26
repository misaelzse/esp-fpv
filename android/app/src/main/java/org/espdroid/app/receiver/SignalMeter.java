package org.espdroid.app.receiver;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Follows the strength of the signal. The firmware reports it once per second, after a key that turns the reports on
 * and off. It keeps the signal at a constant level by changing its gain, so the gain tells how strong the signal is:
 * the recordings in the C5VRX project go from 20 beside the drone to 83 without a signal, about 1 dB per step.
 */
final class SignalMeter {
    static final int UNKNOWN = -1;
    static final long FRESH_MS = 3000;
    static final long RETRY_MS = 4000;
    static final int MAX_TRIES = 3;
    private static final int NEAR_GAIN = 20;
    private static final int FAR_GAIN = 80;

    private static final Pattern REPORT = Pattern.compile("^FIELD_DIAG t=\\d+ .*?\\bgain=(\\d+) .*");

    private boolean on;
    private int strength;
    private long reportedAt = Long.MIN_VALUE / 2;
    private long pressedAt = Long.MIN_VALUE / 2;
    private int tries;

    void line(String text, long now) {
        if (text.startsWith("FIELD_DIAG stream=")) on = text.startsWith("FIELD_DIAG stream=1");
        Matcher report = REPORT.matcher(text);
        if (!report.matches()) return;
        on = true;
        reportedAt = now;
        int gain = Integer.parseInt(report.group(1));
        strength = Math.max(0, Math.min(100, (FAR_GAIN - gain) * 100 / (FAR_GAIN - NEAR_GAIN)));
    }

    /** The key to press now, or null. The key is a toggle, so it is not pressed again once the reports are on. */
    ReceiverKey next(long now) {
        if (on || tries >= MAX_TRIES || now - pressedAt < RETRY_MS) return null;
        pressedAt = now;
        tries++;
        return ReceiverKey.SIGNAL_REPORTS;
    }

    boolean on() {
        return on;
    }

    /** From 0 to 100, or UNKNOWN. */
    int strength(long now) {
        return now - reportedAt < FRESH_MS ? strength : UNKNOWN;
    }
}

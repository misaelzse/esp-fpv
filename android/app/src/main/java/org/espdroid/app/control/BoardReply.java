package org.espdroid.app.control;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** What the board answers to each command. */
record BoardReply(int sequence, boolean linked, boolean holding, boolean arming, Gate gate, int heldMs) {
    /** Why the board would not arm now, in the words of the firmware. */
    enum Gate { READY, SETTLE, LINK, CENTER, MODE, POWER, DISARM, SLOW, LIMIT }

    static final int HOLD_MS = 700;
    private static final Pattern LINE = Pattern.compile(
            "BA2 (\\d{1,5}) ([01]) ([01]) ([01]) (ready|settle|link|center|mode|power|disarm|slow|limit) (\\d{1,4})");

    /** Null for any other line. */
    static BoardReply parse(String line) {
        Matcher m = LINE.matcher(line);
        if (!m.matches()) return null;
        return new BoardReply(Integer.parseInt(m.group(1)), m.group(2).equals("1"), m.group(3).equals("1"),
                m.group(4).equals("1"), Gate.valueOf(m.group(5).toUpperCase(Locale.ROOT)), Integer.parseInt(m.group(6)));
    }

    /** False if the board claims to do something that it was not asked for. */
    boolean answers(int sent, ControlFrame frame) {
        if (sequence != sent || holding && !frame.arm()) return false;
        return holding ? arming == heldMs >= HOLD_MS : !arming && heldMs == 0;
    }
}

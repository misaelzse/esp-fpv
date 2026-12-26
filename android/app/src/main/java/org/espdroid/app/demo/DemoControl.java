package org.espdroid.app.demo;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.function.LongConsumer;
import java.util.function.LongSupplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.espdroid.app.receiver.Link;

/** Stands in for the control board and for the drone that answers it: the same lines, limits and times. */
public final class DemoControl implements Link {
    private static final Pattern COMMAND = Pattern.compile("B2 (\\d{5}) (\\d{4}) (\\d{4}) (\\d{4}) (\\d{4}) ([01]) ([01])");
    private static final long READ_WAIT_MS = 10;
    private static final long SEARCH_MS = 2500;
    private static final long COMMANDS_MS = 280;
    private static final long PRESS_MS = 700;
    private static final long ARM_MS = 2000;
    private static final long COOLDOWN_MS = 600;
    private static final long NEUTRAL_MS = 300;
    private static final long NEVER = Long.MAX_VALUE;

    private final LongSupplier clock;
    private final LongConsumer pause;
    private final ByteArrayOutputStream waiting = new ByteArrayOutputStream();
    private final StringBuilder typed = new StringBuilder();
    private boolean session;
    private long began = NEVER;
    private long lastCommand;
    private int sequence;
    private int roll = 1500;
    private int pitch = 1500;
    private boolean horizon;
    private long restSince = NEVER;
    private long holdSince = NEVER;
    private long armSince = NEVER;
    private long restUntil;
    private boolean limited;
    private boolean droneArmed;
    private long nextLink;
    private long nextMode;
    private long nextBattery;
    private long nextAttitude;
    private int frames;

    /** The clock gives milliseconds, and `pause` waits for as many. */
    public DemoControl(LongSupplier clock, LongConsumer pause) {
        this.clock = clock;
        this.pause = pause;
    }

    @Override public int read(byte[] buffer) {
        pause.accept(READ_WAIT_MS);
        long now = clock.getAsLong();
        if (session) watch(now);
        if (linked(now)) report(now);
        byte[] all = waiting.toByteArray();
        int count = Math.min(buffer.length, all.length);
        System.arraycopy(all, 0, buffer, 0, count);
        waiting.reset();
        waiting.write(all, count, all.length - count);
        return count;
    }

    private boolean linked(long now) {
        return session && began != NEVER && now - began >= SEARCH_MS;
    }

    private void watch(long now) {
        if (now - lastCommand >= COMMANDS_MS) {
            finish();
        } else if (armSince != NEVER && now - armSince >= ARM_MS) {
            release(now);
            limited = true;
        }
    }

    private void report(long now) {
        if (now >= nextLink) {
            nextLink = now + 200;
            say("BL %d %d 0 %d 28 1", ++frames, 58 + frames / 7 % 5, 92 + frames / 5 % 7);
        }
        if (now >= nextMode) {
            nextMode = now + 300;
            droneArmed = armSince != NEVER;
            say("BF %s%s", horizon ? "HOR" : "ANGL", droneArmed ? "" : "*");
        }
        if (now >= nextBattery) {
            nextBattery = now + 1000;
            say("BB 39 %d 24 71", droneArmed ? 9 : 3);
        }
        if (now >= nextAttitude) {
            nextAttitude = now + 100;
            say("BI %d %d 0", (roll - 1500) * 10, (pitch - 1500) * 10);
        }
    }

    @Override public void write(byte[] data) {
        for (byte value : data) {
            if (value != '\n') {
                typed.append((char) value);
                continue;
            }
            String line = typed.toString();
            typed.setLength(0);
            if (!line.isEmpty()) command(line, clock.getAsLong());
        }
    }

    private void command(String line, long now) {
        if (session) {
            Matcher m = COMMAND.matcher(line);
            if (!m.matches() || !control(m, now)) finish();
        } else if (line.equals("BENCH65")) {
            session = true;
            began = NEVER;
            lastCommand = now;
            sequence = 0;
            restSince = NEVER;
            restUntil = 0;
            limited = false;
            say("BENCH65 READY 2");
        } else {
            say(line.equals("CONTROLS?") ? "CONTROLS 1" : "ERR command");
        }
    }

    /** False for a command that the firmware would take as a reason to end the session. */
    private boolean control(Matcher m, long now) {
        int[] v = new int[5];
        for (int i = 0; i < v.length; i++) v[i] = Integer.parseInt(m.group(i + 1));
        boolean wide = m.group(6).equals("1");
        boolean arm = m.group(7).equals("1");
        boolean rest = v[1] == 1500 && v[2] == 1500 && v[3] == 1500 && v[4] == 1000 && !wide;
        boolean inside = v[4] >= 1000 && v[4] <= 1193;
        for (int i = 1; i <= 3; i++) inside &= v[i] >= 1300 && v[i] <= 1700;
        if (v[0] != sequence + 1 || !inside || arm && (!rest || !linked(now))) return false;
        if (!rest && (!linked(now) || holdSince != NEVER || limited || now < restUntil)) return false;
        if (began == NEVER) began = now;
        sequence = v[0];
        lastCommand = now;
        roll = v[1];
        pitch = v[2];
        horizon = wide;
        if (!rest) restSince = NEVER;
        else if (restSince == NEVER) restSince = now;
        if (!arm) release(now);
        else if (gate(now).equals("ready")) press(now);
        say("BA2 %d %d %d %d %s %d", sequence, linked(now) ? 1 : 0, holdSince == NEVER ? 0 : 1, armSince == NEVER ? 0 : 1,
                gate(now), holdSince == NEVER ? 0 : now - holdSince);
        return true;
    }

    private void press(long now) {
        if (holdSince == NEVER) holdSince = now;
        else if (armSince == NEVER && now - holdSince >= PRESS_MS) armSince = now;
    }

    private void release(long now) {
        if (armSince != NEVER) restUntil = now + COOLDOWN_MS;
        holdSince = armSince = NEVER;
        limited = false;
    }

    private String gate(long now) {
        if (!linked(now)) return "link";
        if (limited) return "limit";
        if (armSince == NEVER && droneArmed) return "disarm";
        if (now < restUntil) return "settle";
        return restSince == NEVER || now - restSince < NEUTRAL_MS ? "center" : "ready";
    }

    private void finish() {
        session = false;
        holdSince = armSince = NEVER;
        droneArmed = false;
        roll = pitch = 1500;
        say("BEND %d 0 0 0 0", sequence);
    }

    private void say(String format, Object... values) {
        byte[] line = (String.format(Locale.ROOT, format, values) + "\n").getBytes(StandardCharsets.US_ASCII);
        waiting.write(line, 0, line.length);
    }

    @Override public void close() {}
}

package org.espdroid.app.control;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.function.LongSupplier;
import org.espdroid.app.control.BoardReply.Gate;
import org.espdroid.app.control.ControlState.Arm;
import org.espdroid.app.receiver.Link;
import org.espdroid.app.stream.StreamReader;
import org.espdroid.app.stream.VideoRow;

/**
 * Drives a drone on the bench through a board with the control firmware. The board transmits only while fresh commands
 * arrive, and applies the limits by itself. This class asks for nothing that the board would refuse, because a wrong
 * command ends the session. The link stays open for the next session.
 */
public final class ControlSession implements Runnable {
    /** Called by the thread of the session. */
    public interface Listener {
        void changed(ControlState state);
        /** The last call. */
        void ended(ControlEnd reason);
    }

    static final long SCREEN_MS = 250;
    static final long SEARCH_MS = 45_000;
    private static final long HANDSHAKE_MS = 1000;
    private static final long PERIOD_MS = 60;    /* with a read of 100 ms in between, still under the 190 ms of a press */
    private static final long REPLY_MS = 187;
    private static final long REST_MS = 700;
    private static final long DISARM_MS = 1600;
    private static final long GOODBYE_MS = 580;

    private final Link link;
    private final Listener listener;
    private final boolean disarmedOnly;
    private final LongSupplier clock;
    private final DroneReports reports = new DroneReports();
    private final StreamReader reader = new StreamReader(new StreamReader.Output() {
        @Override public void row(VideoRow row) {}

        @Override public void line(String line) {
            hear(line);
        }
    });
    private volatile Sticks sticks = Sticks.REST;
    private volatile boolean horizon;
    private volatile boolean pressed;
    private volatile boolean stopped;
    private volatile long screenAt;

    private boolean ready;
    private ControlEnd end;
    private ControlFrame sent = ControlFrame.REST;
    private int sequence;
    private boolean waiting;
    private long sentAt;
    private long searchedSince;
    private BoardReply reply;
    private boolean spent;             /* this press has had its attempt */
    private ArmBlock refusal;          /* why it ended */
    private long restUntil;
    private long releasedAt = -1;      /* waiting for the drone to say that it is disarmed */
    private ControlState shown;

    /** The clock gives milliseconds. */
    public ControlSession(Link link, Listener listener, LongSupplier clock) {
        this(link, listener, clock, link.serialBridge());
    }

    ControlSession(Link link, Listener listener, LongSupplier clock, boolean experimental) {
        disarmedOnly = experimental || link.serialBridge();
        this.link = link;
        this.listener = listener;
        this.clock = clock;
        screenAt = clock.getAsLong();
    }

    /** Call it all the time from the main thread, at least every 100 ms. Without it the session ends. */
    public void screenAlive() {
        screenAt = clock.getAsLong();
    }

    /** From any thread. Ignored while ARM is pressed, which needs the sticks at rest. */
    public void move(Sticks next) {
        sticks = next;
    }

    /** From any thread. Angle otherwise. */
    public void horizon(boolean on) {
        horizon = on;
    }

    /** From any thread, with every press and release of ARM. */
    public void press(boolean down) {
        pressed = down && !disarmedOnly;
    }

    /** From any thread. */
    public void stop() {
        stopped = true;
    }

    @Override public void run() {
        try {
            if (stopped) {
                end(ControlEnd.STOPPED);
                return;
            }
            link.write("\nBENCH65\n".getBytes(StandardCharsets.US_ASCII));
            long started = clock.getAsLong();
            show(new ControlState(ControlState.Phase.CONNECTING, DroneReading.NONE, ArmBlock.NO_LINK, Arm.OFF, false));
            while (end == null) {
                listen();
                long now = clock.getAsLong();
                if (stopped) end(ControlEnd.STOPPED);
                else if (now - screenAt >= SCREEN_MS) end(ControlEnd.SCREEN_STALLED);
                else if (ready) step(now);
                else if (now - started >= HANDSHAKE_MS) end(ControlEnd.WRONG_FIRMWARE);
            }
            if (ready && end != ControlEnd.ENDED_BY_BOARD) sayGoodbye();
        } catch (IOException e) {
            end(ControlEnd.CONNECTION_LOST);
        } finally {
            listener.ended(end);
        }
    }

    /** The first reason stays. */
    private void end(ControlEnd reason) {
        if (end == null) end = reason;
    }

    private void listen() throws IOException {
        byte[] buffer = new byte[1024];
        reader.push(buffer, link.read(buffer));
    }

    /** The board also stops by itself without commands. This only makes it sooner. */
    private void sayGoodbye() throws IOException {
        link.write("STOP\n".getBytes(StandardCharsets.US_ASCII));
        long until = clock.getAsLong() + GOODBYE_MS;
        ready = true;
        while (ready && clock.getAsLong() < until) listen();
    }

    private void hear(String line) {
        long now = clock.getAsLong();
        if (ready && disarmedOnly && (line.equals("BF !FS!") ||
                line.startsWith("BL ") && !line.endsWith(" 1"))) {
            end(ControlEnd.CONNECTION_LOST);
            return;
        }
        if (!ready) {
            if (line.equals("BENCH65 READY 2")) {
                ready = true;
                searchedSince = now;
            } else if (line.equals("ERR bench")) {
                end(ControlEnd.NOT_PAIRED);
            } else if (line.equals("BENCH65 READY") || line.startsWith("ERR ")) {
                end(ControlEnd.WRONG_FIRMWARE);
            }
        } else if (line.startsWith("BEND ")) {
            ready = false;
            end(ControlEnd.ENDED_BY_BOARD);
        } else if (line.startsWith("BA2 ")) {
            answered(BoardReply.parse(line), now);
        } else {
            reports.line(line, now);
        }
    }

    private void answered(BoardReply next, long now) {
        if (next == null || !waiting || !next.answers(sequence, sent)) {
            end(ControlEnd.CONNECTION_LOST);
            return;
        }
        waiting = false;
        if (sent.arm() && !next.holding()) spend(blockOf(next.gate()));
        if (reply != null && reply.arming() && !next.arming()) {
            restUntil = now + REST_MS;
            releasedAt = now;
        }
        reply = next;
    }

    private void step(long now) throws IOException {
        if (reply == null || !reply.linked()) {
            if (now - searchedSince >= SEARCH_MS) end(ControlEnd.DRONE_NOT_FOUND);
        } else {
            searchedSince = now;
        }
        watchDisarm(now);
        if (waiting && now - sentAt >= REPLY_MS) end(ControlEnd.CONNECTION_LOST);
        if (sequence == ControlFrame.LAST_SEQUENCE) end(ControlEnd.STOPPED);
        if (end != null) return;
        if (!waiting && (sequence == 0 || now - sentAt >= PERIOD_MS)) send(next(now), now);
        show(state(now));
    }

    /** The drone has the last word on whether it is armed. */
    private void watchDisarm(long now) {
        DroneReading.Status status = reports.read(now).status();
        boolean armed = status == DroneReading.Status.ARMED;
        if (releasedAt >= 0) {
            boolean said = status != DroneReading.Status.UNKNOWN && !armed;
            if (said && reply.gate() != Gate.DISARM) releasedAt = -1;
            else if (armed && now - releasedAt >= DISARM_MS) end(ControlEnd.ARMED_UNEXPECTEDLY);
        } else if (armed && (reply == null || !reply.arming())) {
            end(ControlEnd.ARMED_UNEXPECTEDLY);
        }
    }

    private void send(ControlFrame frame, long now) throws IOException {
        sent = frame;
        sentAt = now;
        waiting = true;
        link.write(frame.line(++sequence));
    }

    private ControlFrame next(long now) {
        if (!pressed) spent = false;
        if (pressed && !spent) {
            ArmBlock block = armBlock(now);
            if (block == ArmBlock.NONE) return ControlFrame.ARM;
            spend(block);
        }
        /* The board accepts movement only with a live link and outside of an attempt to arm. */
        boolean free = canControl(now) && !reply.holding() && !sent.arm() && !resting(now)
                && !pressed && !refused();
        return free ? ControlFrame.of(sticks, horizon) : ControlFrame.REST;
    }

    private void spend(ArmBlock reason) {
        spent = true;
        refusal = reason == ArmBlock.NONE ? ArmBlock.RELEASE_FIRST : reason;
    }

    private boolean refused() {
        return reply.gate() == Gate.SLOW || reply.gate() == Gate.LIMIT;
    }

    private boolean resting(long now) {
        return now < restUntil || releasedAt >= 0 || reply != null && reply.gate() == Gate.DISARM;
    }

    private ArmBlock armBlock(long now) {
        if (reply == null || !reply.linked()) return ArmBlock.NO_LINK;
        if (releasedAt >= 0) return ArmBlock.WAITING_FOR_DISARM;
        if (now < restUntil) return ArmBlock.SETTLING;
        if (pressed && spent) return refusal;
        ArmBlock drone = reports.block(now, sent.arm());
        if (drone != ArmBlock.NONE) return drone;
        if (!sent.arm() && !ControlFrame.of(sticks, horizon).equals(ControlFrame.REST)) {
            return horizon ? ArmBlock.NOT_IN_ANGLE : ArmBlock.STICKS_NOT_AT_REST;
        }
        return blockOf(reply.gate());
    }

    private static ArmBlock blockOf(Gate gate) {
        return switch (gate) {
            case READY -> ArmBlock.NONE;
            case LINK -> ArmBlock.WEAK_LINK;
            case MODE -> ArmBlock.NOT_IN_ANGLE;
            case POWER -> ArmBlock.NO_VOLTAGE;
            case DISARM -> ArmBlock.WAITING_FOR_DISARM;
            case SETTLE, CENTER -> ArmBlock.SETTLING;
            case SLOW, LIMIT -> ArmBlock.RELEASE_FIRST;
        };
    }

    private boolean canControl(long now) {
        return reply != null && reply.linked() && (!disarmedOnly || reports.hasFreshReturn(now));
    }

    private ControlState state(long now) {
        boolean linked = canControl(now);
        Arm arm = !linked || !reply.holding() ? Arm.OFF : reply.arming() ? Arm.ON : Arm.HOLDING;
        return new ControlState(linked ? ControlState.Phase.CONTROLLING : ControlState.Phase.SEARCHING,
                reports.read(now), armBlock(now), arm, sent.horizon());
    }

    private void show(ControlState state) {
        if (state.equals(shown)) return;
        shown = state;
        listener.changed(state);
    }
}

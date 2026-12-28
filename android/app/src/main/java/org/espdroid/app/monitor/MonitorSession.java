package org.espdroid.app.monitor;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;
import java.util.function.LongSupplier;
import org.espdroid.app.receiver.Link;
import org.espdroid.app.boards.BoardKind;
import org.espdroid.app.control.BenchProfile;
import java.util.Arrays;

/** Owns an identified C6MON port. No command path to a transmitter or a flight controller. */
public final class MonitorSession implements Runnable {
    public enum Phase { PROFILE, START, STREAM, UNPAIRED, FINISHED, LOST, CLOSED, EMPTY, RETRY, SAVING }

    private final Link link;
    private final LongSupplier clock;
    private final Consumer<Phase> ended;
    private final RadioData data = new RadioData();
    private volatile boolean cancelled;
    private volatile Phase phase = Phase.PROFILE;
    private long last;
    private boolean watching;
    private final boolean allowSetup;
    private char[] pending;

    public MonitorSession(Link link, LongSupplier clock, Consumer<Phase> ended) {
        this(link, clock, ended, false);
    }

    public MonitorSession(Link link, LongSupplier clock, Consumer<Phase> ended, boolean allowSetup) {
        this.allowSetup = allowSetup;
        this.link = link;
        this.clock = clock;
        this.ended = ended;
    }

    public RadioData.Reading read() { return data.read(clock.getAsLong()); }
    public Phase phase() { return phase; }
    public void stop() { cancelled = true; }

    public boolean needsProfile() { return phase == Phase.EMPTY || phase == Phase.RETRY; }

    /** Keep the USB port on its single reader thread during setup. */
    public synchronized void submit(char[] phrase) {
        if (cancelled || !allowSetup || !needsProfile() || pending != null) {
            Arrays.fill(phrase, '\0');
            return;
        }
        pending = phrase;
        phase = Phase.SAVING;
    }

    private synchronized char[] take() {
        char[] phrase = pending;
        pending = null;
        return phrase;
    }

    private void setup() throws IOException {
        char[] phrase = take();
        if (phrase == null) throw new IOException("No setup request");
        BenchProfile profile = new BenchProfile(link, clock, BoardKind.MONITOR);
        switch (profile.setup(phrase)) {
            case EXISTS, SAVED -> {
                if (cancelled) return;
                phase = Phase.START;
                watching = true;
                write("WATCH 600\n");
            }
            case DENIED -> phase = Phase.RETRY;
            default -> throw new IOException("Profile readback failed");
        }
        last = clock.getAsLong();
    }

    private void write(String s) throws IOException { link.write(s.getBytes(StandardCharsets.US_ASCII)); }

    @Override public void run() {
        byte[] buf = new byte[4096];
        StringBuilder line = new StringBuilder();
        boolean invalid = false;
        try {
            if (!cancelled) write("ELRSUID?\n");
            last = clock.getAsLong();
            while (!cancelled && active()) {
                if (phase == Phase.SAVING) {
                    setup();
                    continue;
                }
                int n = link.read(buf);
                if (n < 0 || n > buf.length) throw new IOException("Invalid USB read");
                if (needsProfile() || phase == Phase.SAVING) continue;
                long now = clock.getAsLong();
                if (now - last >= 3000) throw new IOException("C6 timeout");
                for (int i = 0; i < n && !cancelled && active(); i++) {
                    int b = buf[i] & 255;
                    if (b == '\n') {
                        if (!invalid && handle(line.toString(), now)) last = now;
                        line.setLength(0);
                        invalid = false;
                    } else if (b != '\r') {
                        if (b < 32 || b > 126 || line.length() >= 224) invalid = true;
                        else if (!invalid) line.append((char) b);
                    }
                }
            }
        } catch (IOException | RuntimeException lost) {
            phase = Phase.LOST;
        } finally {
            char[] unused = take();
            if (unused != null) Arrays.fill(unused, '\0');
            if (watching) {
                try { write("\n"); } catch (IOException | RuntimeException ignored) { /* detached */ }
            }
            if (cancelled) phase = Phase.CLOSED;
            data.line("LOST", clock.getAsLong());
            try { link.close(); } finally { ended.accept(phase); }
        }
    }

    private boolean active() { return phase == Phase.PROFILE || phase == Phase.START || phase == Phase.STREAM
                || needsProfile() || phase == Phase.SAVING; }

    private boolean handle(String s, long now) throws IOException {
        if (phase == Phase.PROFILE && s.equals("ELRSUID SET")) {
            phase = Phase.START;
            watching = true;
            write("WATCH 600\n");
        } else if (phase == Phase.PROFILE && allowSetup && s.equals("ELRSUID NONE")) {
            phase = Phase.EMPTY;
        } else if ((phase == Phase.PROFILE || phase == Phase.START) && (s.equals("ELRSUID NONE") || s.equals("ERR profile"))) {
            phase = Phase.UNPAIRED;
        } else if (phase == Phase.START && s.equals("WATCHING")) {
            phase = Phase.STREAM;
        } else if (phase == Phase.STREAM && s.startsWith("END ")) {
            watching = false;
            phase = Phase.FINISHED;
        } else return phase == Phase.STREAM && data.line(s, now);
        return true;
    }
}

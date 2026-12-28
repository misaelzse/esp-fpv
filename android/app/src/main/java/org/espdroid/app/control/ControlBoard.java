package org.espdroid.app.control;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.LongSupplier;
import java.util.function.Consumer;
import org.espdroid.app.receiver.Link;
import org.espdroid.app.boards.BoardKind;

/** A connected control board, on which one session follows another. For the main thread. */
public final class ControlBoard {
    private final Link link;
    private final LongSupplier clock;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(task -> new Thread(task, "control"));
    private ControlSession session;
    // Boards share one transmitter slot in the app. No second worker starts
    // before the previous one has sent STOP and completed its shutdown.
    private static final Object TRANSMITTER = new Object();
    private final boolean experimental;

    /** The clock gives milliseconds. */
    public ControlBoard(Link link, LongSupplier clock, boolean experimental) {
        this.experimental = experimental;
        this.link = link;
        this.clock = clock;
    }

    /** Ends the session before, if there is one. */
    public ControlSession begin(ControlSession.Listener listener) {
        if (session != null) session.stop();
        ControlSession next = new ControlSession(link, listener, clock, experimental);
        session = next;
        worker.execute(() -> {
            synchronized (TRANSMITTER) { next.run(); }
        });
        return session;
    }

    /** Serialize setup and control writes on this USB connection. */
    public void setup(char[] phrase, Consumer<BenchProfile.Result> done) {
        BoardKind kind = experimental ? BoardKind.TX8266 : BoardKind.CONTROL;
        worker.execute(() -> done.accept(new BenchProfile(link, clock, kind).setup(phrase)));
    }

    /** Ends the session and lets the board go. */
    public void close() {
        if (session != null) session.stop();
        worker.execute(link::close);
        worker.shutdown();
    }
}

package org.espdroid.app.control;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.LongSupplier;
import org.espdroid.app.receiver.Link;

/** A connected control board, on which one session follows another. For the main thread. */
public final class ControlBoard {
    private final Link link;
    private final LongSupplier clock;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(task -> new Thread(task, "control"));
    private ControlSession session;

    /** The clock gives milliseconds. */
    public ControlBoard(Link link, LongSupplier clock) {
        this.link = link;
        this.clock = clock;
    }

    /** Ends the session before, if there is one. */
    public ControlSession begin(ControlSession.Listener listener) {
        if (session != null) session.stop();
        session = new ControlSession(link, listener, clock);
        worker.execute(session);
        return session;
    }

    /** Ends the session and lets the board go. */
    public void close() {
        if (session != null) session.stop();
        worker.execute(link::close);
        worker.shutdown();
    }
}

package org.espdroid.app.boards;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.function.LongSupplier;
import org.espdroid.app.receiver.Link;

/** The connected boards by what they are for. Null where there is none. */
public record Boards(Link video, Link control, Link monitor, Link tx8266) {
    public Boards(Link video, Link control) { this(video, control, null, null); }

    /** Asks all the boards at the same time. Closes those that are unknown or repeated. */
    public static Boards identify(List<Link> links, LongSupplier clock) {
        List<BoardProbe> probes = new ArrayList<>();
        List<Thread> threads = new ArrayList<>();
        BoardKind[] kinds = new BoardKind[links.size()];
        for (int i = 0; i < kinds.length; i++) {
            int index = i;
            BoardProbe probe = new BoardProbe(links.get(i), clock);
            probes.add(probe);
            Thread thread = new Thread(() -> kinds[index] = kindOf(probe), "probe");
            threads.add(thread);
            thread.start();
        }
        Link video = null;
        Link control = null;
        Link monitor = null;
        Link tx8266 = null;
        for (int i = 0; i < kinds.length; i++) {
            finish(threads.get(i));
            Link link = probes.get(i).link();
            if (kinds[i] == BoardKind.VIDEO && video == null) video = link;
            else if (kinds[i] == BoardKind.CONTROL && control == null) control = link;
            else if (kinds[i] == BoardKind.MONITOR && monitor == null) monitor = link;
            else if (kinds[i] == BoardKind.TX8266 && tx8266 == null) tx8266 = link;
            else link.close();
        }
        return new Boards(video, control, monitor, tx8266);
    }

    private static BoardKind kindOf(BoardProbe probe) {
        try {
            return probe.identify();
        } catch (IOException unplugged) {
            return BoardKind.UNKNOWN;
        }
    }

    /** The probes end by themselves, so an interruption only has to be kept. */
    private static void finish(Thread thread) {
        boolean interrupted = false;
        while (true) {
            try {
                thread.join();
                break;
            } catch (InterruptedException e) {
                interrupted = true;
            }
        }
        if (interrupted) Thread.currentThread().interrupt();
    }

    public boolean none() {
        return video == null && control == null && monitor == null && tx8266 == null;
    }

    public void close() {
        if (video != null) video.close();
        if (control != null) control.close();
        if (monitor != null) monitor.close();
        if (tx8266 != null) tx8266.close();
    }
}

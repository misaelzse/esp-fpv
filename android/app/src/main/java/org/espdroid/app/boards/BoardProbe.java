package org.espdroid.app.boards;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.function.LongSupplier;
import org.espdroid.app.receiver.Link;
import org.espdroid.app.receiver.ReceiverText;
import org.espdroid.app.stream.StreamReader;
import org.espdroid.app.stream.VideoRow;

/**
 * Asks a board what it is. The question is a letter and a line end: the video firmware answers the letter with its
 * status, and the control firmware refuses the line as an unknown command. Neither changes anything.
 */
public final class BoardProbe {
    static final long LIMIT_MS = 6000; /* the video firmware speaks at least every 5 s */
    private static final byte[] QUESTION = "\nT\n".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] CONTROL_QUESTION = "CONTROLS?\n".getBytes(StandardCharsets.US_ASCII);

    private final HeardLink link;
    private final LongSupplier clock;
    private final ReceiverText text = new ReceiverText();
    private boolean refused;
    private BoardKind kind;

    /** The clock gives milliseconds. */
    public BoardProbe(Link link, LongSupplier clock) {
        this.link = new HeardLink(link);
        this.clock = clock;
    }

    /** Blocks until the board answers or the time is over. */
    public BoardKind identify() throws IOException {
        StreamReader reader = new StreamReader(new StreamReader.Output() {
            @Override public void row(VideoRow row) {
                kind = BoardKind.VIDEO;
            }

            @Override public void line(String line) {
                hear(line);
            }
        });
        byte[] buffer = new byte[4096];
        long until = clock.getAsLong() + LIMIT_MS;
        boolean asked = false;
        link.write(QUESTION);
        while (kind == null && clock.getAsLong() < until) {
            reader.push(buffer, link.read(buffer));
            if (refused && !asked && kind == null) {
                asked = true;
                link.write(CONTROL_QUESTION);
            }
        }
        link.rewind();
        return kind == null ? BoardKind.UNKNOWN : kind;
    }

    private void hear(String line) {
        text.line(line);
        if (text.recognized()) kind = BoardKind.VIDEO;
        else if (line.equals("CONTROLS 1")) kind = BoardKind.CONTROL;
        else if (line.equals("ERR command")) refused = true;
    }

    /** The board, with everything it said so far still to be read. */
    public Link link() {
        return link;
    }
}

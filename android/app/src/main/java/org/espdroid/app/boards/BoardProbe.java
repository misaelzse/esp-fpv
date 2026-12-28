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
    public static final String C6_ID = "C6MON 1 ESP32-C6 RX-ONLY ELRS3-250";
    public static final String ESP8266_ID = "ESPFPV 1 ESP8266 TX-BENCH 2";
    private static final byte[] ID = "\nID?\n".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] QUESTION = "\nT\n".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] CONTROL_QUESTION = "CONTROLS?\n".getBytes(StandardCharsets.US_ASCII);

    private final HeardLink link;
    private final LongSupplier clock;
    private final ReceiverText text = new ReceiverText();
    private int refusals;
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
        boolean bridge = link.serialBridge();
        int asked = 0;
        link.write(bridge ? ID : QUESTION);
        while (kind == null && clock.getAsLong() < until) {
            reader.push(buffer, link.read(buffer));
            if (kind != null) break;
            if (bridge) {
                if (asked == 0 && clock.getAsLong() >= until - LIMIT_MS + 900) {
                    asked++;
                    link.write(ID);
                }
            } else if (refusals > asked) {
                if (asked == 0) link.write(CONTROL_QUESTION);
                else if (asked == 1) link.write(ID);
                else break;
                asked++;
            }
        }
        if (kind == BoardKind.VIDEO) link.rewind();
        else link.discard();
        return kind == null ? BoardKind.UNKNOWN : kind;
    }

    private void hear(String line) {
        if (kind != null) return;
        if (link.serialBridge()) {
            if (line.equals(ESP8266_ID)) kind = BoardKind.TX8266;
            return;
        }
        if (line.equals(C6_ID)) {
            kind = BoardKind.MONITOR;
            return;
        }
        text.line(line);
        if (text.recognized()) kind = BoardKind.VIDEO;
        else if (line.equals("CONTROLS 1")) kind = BoardKind.CONTROL;
        else if (line.equals("ERR command")) refusals++;
    }

    /** The board, with early video rows preserved. */
    public Link link() {
        return link;
    }
}

package org.espdroid.app.boards;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import org.espdroid.app.receiver.Link;

/** Keeps what was read from a board while it was identified, and gives it again to whoever uses the board next. */
final class HeardLink implements Link {
    private static final int KEPT = 1 << 16;

    private final Link link;
    private final ByteArrayOutputStream heard = new ByteArrayOutputStream();
    private byte[] again;
    private int given;

    HeardLink(Link link) {
        this.link = link;
    }

    @Override public boolean serialBridge() { return link.serialBridge(); }

    /** Discard the probe responses for text protocols, including any ERR command from probing. */
    void discard() {
        again = new byte[0];
        heard.reset();
    }

    /** The next reads start from the beginning. */
    void rewind() {
        again = heard.toByteArray();
        heard.reset();
    }

    @Override public int read(byte[] buffer) throws IOException {
        if (again == null) {
            int count = link.read(buffer);
            if (heard.size() + count <= KEPT) heard.write(buffer, 0, count);
            return count;
        }
        if (given == again.length) return link.read(buffer);
        int count = Math.min(buffer.length, again.length - given);
        System.arraycopy(again, given, buffer, 0, count);
        given += count;
        return count;
    }

    @Override public void write(byte[] data) throws IOException {
        link.write(data);
    }

    @Override public void close() {
        link.close();
    }
}

package org.espdroid.app.stream;

import org.espdroid.app.image.Look;
import org.espdroid.app.image.SteadyRow;

/** The rows received so far, as one picture. The thread of the port writes it and any number of readers copy it. */
public final class Picture {
    private int width;
    private int height;
    private short[] levels = new short[0];
    private boolean[] filled = new boolean[0];
    private Look look = Look.DEFAULT;
    private long version;

    public synchronized void put(VideoRow row) {
        if (row.width() != width || row.height() != height) {
            width = row.width();
            height = row.height();
            levels = new short[width * height];
            filled = new boolean[height];
        }
        SteadyRow.put(row.gray(), levels, row.index() * width, look.steady() && filled[row.index()]);
        filled[row.index()] = true;
        version++;
    }

    public synchronized void clear() {
        width = height = 0;
        levels = new short[0];
        filled = new boolean[0];
        version++;
    }

    /** Changes how every reader shows the picture, so that photos and videos match the screen. */
    public synchronized void setLook(Look look) {
        this.look = look;
        version++;
    }

    public synchronized Look look() {
        return look;
    }

    private synchronized Snapshot newerThan(long seen) {
        if (version == seen) return null;
        byte[] gray = new byte[levels.length];
        for (int i = 0; i < gray.length; i++) gray[i] = SteadyRow.gray(levels[i]);
        return new Snapshot(version, width, height, gray, look);
    }

    /** One byte per pixel, row by row. */
    public record Snapshot(long version, int width, int height, byte[] gray, Look look) {
        public boolean empty() {
            return width == 0;
        }
    }

    /** Follows the changes of a picture. Each reader sees all of them. */
    public static final class Reader {
        private final Picture picture;
        private long seen = -1;

        public Reader(Picture picture) {
            this.picture = picture;
        }

        /** A copy of the picture if it changed since the last call, otherwise null. */
        public Snapshot takeIfChanged() {
            Snapshot snapshot = picture.newerThan(seen);
            if (snapshot != null) seen = snapshot.version();
            return snapshot;
        }
    }
}

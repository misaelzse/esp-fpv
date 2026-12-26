package org.espdroid.app.stream;

import java.util.Arrays;

/** The rows received so far, as one picture. The thread of the port writes it and any number of readers copy it. */
public final class Picture {
    private static final int OPAQUE = 0xff000000;

    private int width;
    private int height;
    private int[] colors = new int[0];
    private long version;

    public synchronized void put(VideoRow row) {
        if (row.width() != width || row.height() != height) {
            width = row.width();
            height = row.height();
            colors = new int[width * height];
            Arrays.fill(colors, OPAQUE);
        }
        int at = row.index() * width;
        for (byte gray : row.gray()) colors[at++] = OPAQUE | (gray & 0xff) * 0x010101;
        version++;
    }

    public synchronized void clear() {
        width = height = 0;
        colors = new int[0];
        version++;
    }

    private synchronized Snapshot newerThan(long seen) {
        return version == seen ? null : new Snapshot(version, width, height, colors.clone());
    }

    /** ARGB colors, row by row. */
    public record Snapshot(long version, int width, int height, int[] colors) {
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

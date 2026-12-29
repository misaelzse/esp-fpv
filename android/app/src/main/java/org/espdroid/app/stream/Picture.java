package org.espdroid.app.stream;

import org.espdroid.app.image.ColorPlane;
import org.espdroid.app.image.Look;
import org.espdroid.app.image.SteadyRow;
import org.espdroid.app.image.Tint;

/** The rows received so far, as one picture. The thread of the port writes it and any number of readers copy it. */
public final class Picture {
    private int width;
    private int height;
    private short[] levels = new short[0];
    private boolean[] filled = new boolean[0];
    private Look look = Look.DEFAULT;
    private ColorPlane color;
    private VideoRow lastRow;
    private long rows;
    private long version;
    private Runnable watcher;

    public synchronized void put(VideoRow row) {
        if (row.width() != width || row.height() != height) {
            width = row.width();
            height = row.height();
            levels = new short[width * height];
            filled = new boolean[height];
            color = null;
        }
        SteadyRow.put(row.gray(), levels, row.index() * width, look.steady() && filled[row.index()]);
        filled[row.index()] = true;
        lastRow = row;
        rows++;
        change();
    }

    /** Color counts only right after the grey row that it belongs to. */
    public synchronized void putColor(ColorRow row) {
        if (lastRow == null || row.index() != lastRow.index() || row.picture() != lastRow.picture()
                || row.width() != width || row.height() != height) return;
        lastRow = null;
        if (color == null) color = new ColorPlane(height);
        color.put(row.index(), row.pairs(), rows);
        change();
    }

    public synchronized void clear() {
        width = height = 0;
        levels = new short[0];
        filled = new boolean[0];
        color = null;
        lastRow = null;
        change();
    }

    /** For another channel, whose picture must not take the color of the last one. */
    public synchronized void forgetColor() {
        if (color == null) return;
        color = null;
        lastRow = null;
        change();
    }

    /** Changes how every reader shows the picture, so that photos and videos match the screen. */
    public synchronized void setLook(Look look) {
        this.look = look;
        change();
    }

    /** Calls this after every change, by the thread that made it. It has to be quick. Null ends it. */
    public synchronized void watch(Runnable watcher) {
        this.watcher = watcher;
    }

    private void change() {
        version++;
        if (watcher != null) watcher.run();
    }

    public synchronized Look look() {
        return look;
    }

    private synchronized Snapshot newerThan(long seen) {
        if (version == seen) return null;
        byte[] gray = new byte[levels.length];
        for (int i = 0; i < gray.length; i++) gray[i] = SteadyRow.gray(levels[i]);
        Tint tint = color == null || !look.tinted() ? null : color.tint(rows);
        return new Snapshot(version, width, height, gray, tint, look);
    }

    /** One byte per pixel, row by row. The tint is null without color. */
    public record Snapshot(long version, int width, int height, byte[] gray, Tint tint, Look look) {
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

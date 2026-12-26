package org.espdroid.app.stream;

import java.util.Arrays;

/** The rows received so far, as one picture. Written by the thread of the port and read by the one that draws. */
public final class Picture {
    private static final int OPAQUE = 0xff000000;

    private int width;
    private int height;
    private int[] colors = new int[0];
    private boolean changed;

    public synchronized void put(VideoRow row) {
        if (row.width() != width || row.height() != height) {
            width = row.width();
            height = row.height();
            colors = new int[width * height];
            Arrays.fill(colors, OPAQUE);
        }
        int at = row.index() * width;
        for (byte gray : row.gray()) colors[at++] = OPAQUE | (gray & 0xff) * 0x010101;
        changed = true;
    }

    public synchronized void clear() {
        width = height = 0;
        colors = new int[0];
        changed = true;
    }

    /** A copy of the picture if it changed since the last call, otherwise null. An empty picture has width 0. */
    public synchronized Snapshot takeIfChanged() {
        if (!changed) return null;
        changed = false;
        return new Snapshot(width, height, colors.clone());
    }

    /** ARGB colors, row by row. */
    public record Snapshot(int width, int height, int[] colors) {}
}

package org.espdroid.app.stream;

/** Pictures per second, counted from the rows received: the firmware sends the rows of a picture out of order. */
public final class PictureRate {
    private static final long WINDOW_MS = 2000;

    private long windowStart = -1;
    private int rows;
    private int height;
    private float perSecond;

    public void add(VideoRow row) {
        rows++;
        height = row.height();
    }

    /** Call often. The value changes once per window. */
    public float at(long nowMs) {
        if (windowStart < 0) windowStart = nowMs;
        long passed = nowMs - windowStart;
        if (passed >= WINDOW_MS) {
            perSecond = height == 0 ? 0 : rows * 1000f / passed / height;
            windowStart = nowMs;
            rows = 0;
        }
        return perSecond;
    }
}

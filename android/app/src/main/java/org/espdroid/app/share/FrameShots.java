package org.espdroid.app.share;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.RectF;
import android.os.SystemClock;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import org.espdroid.app.capture.Frame;
import org.espdroid.app.stream.Picture;

/** Compresses the picture once for everyone who watches, and only while somebody does. */
final class FrameShots implements ShotSource {
    private static final int WIDTH = 640;
    private static final int HEIGHT = 480;
    private static final int QUALITY = 70;
    private static final long APART_MS = 100;
    private static final long LONGEST_WAIT_MS = 2000;

    private final Frame frame;
    private final Bitmap bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888);
    private final Canvas canvas = new Canvas(bitmap);
    private final RectF place = new RectF(0, 0, WIDTH, HEIGHT);
    private Shot last = new Shot(0, new byte[0]);
    private long takenAt;

    FrameShots(Picture picture) {
        frame = new Frame(picture);
    }

    @Override public synchronized Shot newerThan(long number) throws IOException, InterruptedException {
        long end = SystemClock.elapsedRealtime() + LONGEST_WAIT_MS;
        while (true) {
            long now = SystemClock.elapsedRealtime();
            if (now - takenAt >= APART_MS && frame.update() && !frame.empty()) take(now);
            if (last.number() > 0 && last.number() != number) return last;
            if (now >= end) return null;
            wait(APART_MS / 4);
        }
    }

    private void take(long now) throws IOException {
        frame.draw(canvas, place);
        ByteArrayOutputStream jpeg = new ByteArrayOutputStream();
        if (!bitmap.compress(Bitmap.CompressFormat.JPEG, QUALITY, jpeg)) throw new IOException("compression failed");
        last = new Shot(last.number() + 1, jpeg.toByteArray());
        takenAt = now;
    }
}

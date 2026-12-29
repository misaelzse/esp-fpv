package org.espdroid.app.capture;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import org.espdroid.app.image.Toner;
import org.espdroid.app.stream.Picture;

/** The latest state of a picture, ready to draw. Analog video is 4:3 whatever its number of pixels. */
public final class Frame {
    public static final float SHAPE = 4f / 3;

    private final Paint smooth = new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Picture.Reader reader;
    private final Toner toner = new Toner();
    private int[] colors = new int[0];
    private Bitmap bitmap;

    public Frame(Picture picture) {
        reader = new Picture.Reader(picture);
    }

    /** Takes the changes since the last call. Returns false if there were none. */
    public boolean update() {
        Picture.Snapshot snapshot = reader.takeIfChanged();
        if (snapshot == null) return false;
        int width = snapshot.width();
        int height = snapshot.height();
        if (snapshot.empty()) {
            bitmap = null;
            return true;
        }
        if (bitmap == null || bitmap.getWidth() != width || bitmap.getHeight() != height) {
            bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            colors = new int[width * height];
        }
        toner.paint(snapshot.gray(), snapshot.look(), colors);
        if (snapshot.tint() != null) snapshot.tint().apply(snapshot.gray(), colors);
        bitmap.setPixels(colors, 0, width, 0, 0, width, height);
        return true;
    }

    public boolean empty() {
        return bitmap == null;
    }

    public void draw(Canvas canvas, RectF place) {
        if (bitmap != null) canvas.drawBitmap(bitmap, null, place, smooth);
    }
}

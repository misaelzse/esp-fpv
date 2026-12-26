package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.view.View;
import org.espdroid.app.stream.Picture;

/** Draws the picture as large as fits, in the 4:3 shape of analog video whatever its number of pixels. */
public final class PictureView extends View {
    private static final float SHAPE = 4f / 3;

    private final Paint smooth = new Paint(Paint.FILTER_BITMAP_FLAG);
    private final RectF place = new RectF();
    private Picture picture;
    private Bitmap bitmap;

    public PictureView(Context context, AttributeSet attributes) {
        super(context, attributes);
    }

    /** Starts drawing this picture. Null leaves the view black and still. */
    void show(Picture source) {
        picture = source;
        bitmap = null;
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        canvas.drawColor(Color.BLACK);
        if (picture == null) return;
        Picture.Snapshot snapshot = picture.takeIfChanged();
        if (snapshot != null) update(snapshot);
        if (bitmap != null) {
            float width = Math.min(getWidth(), getHeight() * SHAPE);
            float height = width / SHAPE;
            place.set(0, 0, width, height);
            place.offset((getWidth() - width) / 2, (getHeight() - height) / 2);
            canvas.drawBitmap(bitmap, null, place, smooth);
        }
        postInvalidateOnAnimation(); /* rows arrive all the time, so look again at the next refresh of the screen */
    }

    private void update(Picture.Snapshot snapshot) {
        int width = snapshot.width();
        int height = snapshot.height();
        if (width == 0) {
            bitmap = null;
            return;
        }
        if (bitmap == null || bitmap.getWidth() != width || bitmap.getHeight() != height) {
            bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        }
        bitmap.setPixels(snapshot.colors(), 0, width, 0, 0, width, height);
    }
}

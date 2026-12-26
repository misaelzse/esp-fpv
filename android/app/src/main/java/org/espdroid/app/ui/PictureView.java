package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.view.View;
import org.espdroid.app.capture.Frame;
import org.espdroid.app.stream.Picture;

/** Draws the picture as large as fits. */
public final class PictureView extends View {
    private final RectF place = new RectF();
    private Frame frame;

    public PictureView(Context context, AttributeSet attributes) {
        super(context, attributes);
    }

    /** Starts drawing this picture. Null leaves the view black and still. */
    void show(Picture picture) {
        frame = picture == null ? null : new Frame(picture);
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        canvas.drawColor(Color.BLACK);
        if (frame == null) return;
        frame.update();
        float width = Math.min(getWidth(), getHeight() * Frame.SHAPE);
        float height = width / Frame.SHAPE;
        place.set(0, 0, width, height);
        place.offset((getWidth() - width) / 2, (getHeight() - height) / 2);
        frame.draw(canvas, place);
        postInvalidateOnAnimation(); /* rows arrive all the time, so look again at the next refresh of the screen */
    }
}

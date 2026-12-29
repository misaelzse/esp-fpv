package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.RectF;
import android.os.SystemClock;
import android.util.AttributeSet;
import android.view.View;
import org.espdroid.app.capture.Frame;
import org.espdroid.app.stream.Picture;

/** Draws the picture as large as fits, once for all rows that arrived since the last refresh of the screen. */
public final class PictureView extends View {
    private static final long LEAST_PAUSE_MS = 13; /* every refresh at 60 Hz, every second one at 120 Hz */

    private final RectF place = new RectF();
    private Picture picture;
    private Frame frame;
    private volatile long drawnAt;
    private volatile boolean upToDate;

    public PictureView(Context context, AttributeSet attributes) {
        super(context, attributes);
    }

    /** Starts drawing this picture. Null leaves the view black and still. */
    void show(Picture next) {
        if (picture != null) picture.watch(null);
        picture = next;
        frame = next == null ? null : new Frame(next);
        if (next != null) next.watch(this::changed);
        invalidate();
    }

    /** For each received row, by the thread of the port. Only the first one after a drawing asks for the next drawing. */
    private void changed() {
        if (!upToDate) return;
        upToDate = false;
        long pause = drawnAt + LEAST_PAUSE_MS - SystemClock.uptimeMillis();
        if (pause > 0) postInvalidateDelayed(pause);
        else postInvalidateOnAnimation();
    }

    @Override protected void onDraw(Canvas canvas) {
        canvas.drawColor(Color.BLACK);
        if (frame == null) return;
        drawnAt = SystemClock.uptimeMillis();
        upToDate = true; /* before the update, so that a row that arrives during it is not forgotten */
        frame.update();
        float width = Math.min(getWidth(), getHeight() * Frame.SHAPE);
        float height = width / Frame.SHAPE;
        place.set(0, 0, width, height);
        place.offset((getWidth() - width) / 2, (getHeight() - height) / 2);
        frame.draw(canvas, place);
    }
}

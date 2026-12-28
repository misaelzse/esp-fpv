package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.view.View;
import java.util.Arrays;
import org.espdroid.app.R;

/** Only the two visual markers are interpolated. Numeric readings are the latest received values. */
public final class RadioPicture extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final RectF target = new RectF();
    private final Path shape = new Path();
    private final float[] shown = new float[4];
    private Bitmap photo;
    private int[] channels;
    private long stamp;

    public RadioPicture(Context c, AttributeSet a) { super(c, a); }

    @Override protected void onMeasure(int w, int h) {
        int width = MeasureSpec.getSize(w);
        setMeasuredDimension(width, Math.round(width / 1.73f));
    }

    @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        float crop = -.494f * h;
        target.set(-.05f*w, crop, 1.05f*w, crop + 1.1f*w);
        shape.reset();
        shape.addRoundRect(0, 0, w, h, w*.04f, w*.04f, Path.Direction.CW);
    }

    void display(int[] next) {
        if (Arrays.equals(channels, next)) return;
        if (next == null || channels == null) stamp = 0;
        channels = next;
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        if (photo == null) photo = BitmapFactory.decodeResource(getResources(), R.drawable.literadio_3);
        canvas.clipPath(shape);
        canvas.drawBitmap(photo, null, target, paint);
        if (channels == null) return;
        long now = getDrawingTime();
        float alpha = stamp == 0 ? 1 : 1 - (float) Math.exp(-Math.max(1, now - stamp) / 22.);
        stamp = now;
        for (int i = 0; i < 4; i++) {
            shown[i] += (channels[i] - shown[i]) * alpha;
            if (Math.abs(channels[i] - shown[i]) > 1) postInvalidateOnAnimation();
        }
        mark(canvas, .271f, 3, 2);
        mark(canvas, .7275f, 0, 1);
    }

    private float delta(int axis) { return Math.max(-.5f, Math.min(.5f, (shown[axis] - 1500) / 1024)); }

    private void mark(Canvas c, float center, int x, int y) {
        float h = getHeight() * (.38f - .235f * delta(y));
        float w = getWidth() * (center + .14f * delta(x));
        float radius = getWidth() * .028f;
        paint.setColor(Color.BLACK);
        c.drawCircle(w, h, radius * 1.24f, paint);
        paint.setColor(Color.WHITE);
        c.drawCircle(w, h, radius * 1.1f, paint);
        paint.setColor(ColorScheme.color(getContext(), R.attr.controlColor));
        c.drawCircle(w, h, radius * .9f, paint);
    }
}

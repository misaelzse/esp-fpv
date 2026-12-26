package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.util.AttributeSet;
import android.view.View;
import org.espdroid.app.R;
import org.espdroid.app.control.DroneReading.Attitude;

/** The horizon as the drone measures it. Without a recent measurement it shows none. */
public final class AttitudeView extends View {
    private static final float DEGREES = 45; /* from the centre to the edge */

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path circle = new Path();
    private final float density = getResources().getDisplayMetrics().density;
    private Attitude attitude;

    public AttitudeView(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    void display(Attitude next) {
        if (java.util.Objects.equals(attitude, next)) return;
        attitude = next;
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        float middle = getWidth() / 2f;
        float radius = middle - density;
        circle.reset();
        circle.addCircle(middle, middle, radius, Path.Direction.CW);
        canvas.save();
        canvas.clipPath(circle);
        canvas.drawColor(getContext().getColor(R.color.key_face));
        if (attitude != null) {
            canvas.rotate((float) -attitude.roll(), middle, middle);
            float horizon = middle + (float) attitude.pitch() / DEGREES * radius;
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(getContext().getColor(R.color.button));
            canvas.drawRect(-getWidth(), horizon, 2f * getWidth(), 3f * getHeight(), paint);
            paint.setColor(ColorScheme.color(getContext(), R.attr.signalColor));
            paint.setStrokeWidth(2 * density);
            canvas.drawLine(-getWidth(), horizon, 2f * getWidth(), horizon, paint);
        }
        canvas.restore();
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(1.2f * density);
        paint.setColor(getContext().getColor(R.color.key_edge));
        canvas.drawCircle(middle, middle, radius, paint);
        paint.setStrokeWidth(3 * density);
        paint.setColor(getContext().getColor(attitude == null ? R.color.bar_idle : R.color.text));
        canvas.drawLine(middle - radius * .45f, middle, middle - radius * .15f, middle, paint);
        canvas.drawLine(middle + radius * .15f, middle, middle + radius * .45f, middle, paint);
        canvas.drawPoint(middle, middle, paint);
    }
}

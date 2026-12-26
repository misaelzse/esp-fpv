package org.espdroid.app.ui;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.res.TypedArray;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.util.AttributeSet;
import android.view.MotionEvent;
import android.view.View;
import org.espdroid.app.R;

/** A stick for one thumb. It goes back to its place when the thumb leaves: the centre, or the bottom for the throttle. */
public final class StickPad extends View {
    interface Listener {
        /** From -1 to 1, right and up positive. */
        void moved(double x, double y);
    }

    private static final float TRAVEL = .36f;  /* of the width, so that the knob never leaves the pad */
    private static final double DEAD = .035;
    private static final double BOTTOM = -.96; /* a thumb that only rests on the knob gives no throttle */

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float density = getResources().getDisplayMetrics().density;
    private final int accent;
    private final boolean throttle;
    private Listener listener;
    private boolean held;
    private double x;
    private double y;

    public StickPad(Context context, AttributeSet attrs) {
        super(context, attrs);
        TypedArray values = context.obtainStyledAttributes(attrs, R.styleable.StickPad);
        throttle = values.getBoolean(R.styleable.StickPad_throttle, false);
        values.recycle();
        accent = ColorScheme.color(context, R.attr.controlColor);
        rest();
    }

    void onMove(Listener next) {
        listener = next;
    }

    @Override public void setEnabled(boolean enabled) {
        super.setEnabled(enabled);
        setAlpha(enabled ? 1 : .4f);
        if (!enabled) release();
    }

    private void rest() {
        x = 0;
        y = throttle ? -1 : 0;
    }

    private void release() {
        held = false;
        rest();
        tell();
    }

    private void tell() {
        if (listener != null) listener.moved(x, y);
        invalidate();
    }

    @SuppressLint("ClickableViewAccessibility") /* a click has no position */
    @Override public boolean onTouchEvent(MotionEvent event) {
        if (!isEnabled()) return false;
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE -> {
                held = true;
                float travel = getWidth() * TRAVEL;
                x = near(within((event.getX() - getWidth() / 2f) / travel));
                y = within((getHeight() / 2f - event.getY()) / travel);
                if (throttle) y = y <= BOTTOM ? -1 : y;
                else y = near(y);
                tell();
            }
            case MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> release();
            default -> { }
        }
        return true;
    }

    private static double within(double value) {
        return Math.max(-1, Math.min(1, value));
    }

    private static double near(double value) {
        return Math.abs(value) < DEAD ? 0 : value;
    }

    @Override protected void onDraw(Canvas canvas) {
        float middle = getWidth() / 2f;
        float edge = middle - density;
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(getContext().getColor(R.color.key_face));
        canvas.drawCircle(middle, middle, edge, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(1.2f * density);
        paint.setColor(held ? accent : getContext().getColor(R.color.key_edge));
        canvas.drawCircle(middle, middle, edge, paint);
        paint.setColor(getContext().getColor(R.color.key_edge));
        float travel = getWidth() * TRAVEL;
        canvas.drawLine(middle - travel, middle, middle + travel, middle, paint);
        canvas.drawLine(middle, middle - travel, middle, middle + travel, paint);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(held ? accent : getContext().getColor(R.color.text));
        canvas.drawCircle(middle + (float) x * travel, middle - (float) y * travel, getWidth() * .115f, paint);
    }
}

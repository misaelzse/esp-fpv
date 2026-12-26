package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.Rect;
import android.os.Build;
import android.util.AttributeSet;
import android.view.View;
import android.view.ViewGroup;
import java.util.List;
import org.espdroid.app.R;

/** One stick per thumb at the bottom. The keys go between them in landscape, and above them in portrait. */
public final class ControlLayout extends ViewGroup {
    private final float density = getResources().getDisplayMetrics().density;

    public ControlLayout(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    private int dp(int value) {
        return Math.round(value * density);
    }

    private int stick(int width, int height) {
        return width > height ? Math.min(dp(210), Math.min(height - dp(150), (width - dp(330)) / 2))
                : Math.min(dp(210), (width - dp(48)) / 2);
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec);
        int height = MeasureSpec.getSize(heightSpec);
        setMeasuredDimension(width, height);
        boolean wide = width > height;
        int stick = Math.max(dp(96), stick(width, height));
        exactly(findViewById(R.id.left_stick), stick, stick);
        exactly(findViewById(R.id.right_stick), stick, stick);
        int free = wide ? width - 2 * stick - dp(72) : width - dp(24);
        most(findViewById(R.id.control_keys), Math.min(free, dp(360)), height);
        most(findViewById(R.id.reading), width - dp(72), height);
        most(findViewById(R.id.hint), Math.min(free, dp(420)), height);
        int horizon = Math.min(dp(150), wide ? height - dp(250) : height - stick - dp(330));
        exactly(findViewById(R.id.attitude), Math.max(0, horizon), Math.max(0, horizon));
        exactly(findViewById(R.id.leave_control), dp(48), dp(48));
        View setup = findViewById(R.id.control_setup);
        most(setup, Math.min(width - dp(24), dp(460)), height - dp(16));
    }

    private static void exactly(View view, int width, int height) {
        view.measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY));
    }

    private static void most(View view, int width, int height) {
        view.measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.AT_MOST),
                MeasureSpec.makeMeasureSpec(height, MeasureSpec.AT_MOST));
    }

    @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
        int width = right - left;
        int height = bottom - top;
        boolean wide = width > height;
        View stick = findViewById(R.id.left_stick);
        View keys = findViewById(R.id.control_keys);
        View hint = findViewById(R.id.hint);
        int size = stick.getMeasuredWidth();
        int side = wide ? dp(24) : (width / 2 - size) / 2;
        int sticks = height - size - dp(wide ? 24 : 28);
        place(stick, side, sticks);
        place(findViewById(R.id.right_stick), width - side - size, sticks);
        if (changed) keepEdgeSwipes(width, side + size, sticks, sticks + size);
        int row = (wide ? height - dp(16) : sticks - dp(16)) - keys.getMeasuredHeight();
        centre(keys, width, row);
        centre(hint, width, row - hint.getMeasuredHeight() - dp(8));
        place(findViewById(R.id.leave_control), dp(8), dp(4));
        View reading = findViewById(R.id.reading);
        place(reading, Math.max(dp(60), (width - reading.getMeasuredWidth()) / 2), dp(6));
        View attitude = findViewById(R.id.attitude);
        int space = hint.getTop() - reading.getBottom();
        centre(attitude, width, reading.getBottom() + (space - attitude.getMeasuredHeight()) / 2);
        View setup = findViewById(R.id.control_setup);
        centre(setup, width, (height - setup.getMeasuredHeight()) / 2);
    }

    /** A thumb that starts at the edge moves a stick. It must not become the gesture to go back. */
    private void keepEdgeSwipes(int width, int reach, int top, int bottom) {
        if (Build.VERSION.SDK_INT < 29) return;
        setSystemGestureExclusionRects(List.of(new Rect(0, top, reach, bottom), new Rect(width - reach, top, width, bottom)));
    }

    private static void place(View view, int x, int y) {
        view.layout(x, y, x + view.getMeasuredWidth(), y + view.getMeasuredHeight());
    }

    private static void centre(View view, int width, int y) {
        place(view, (width - view.getMeasuredWidth()) / 2, y);
    }
}

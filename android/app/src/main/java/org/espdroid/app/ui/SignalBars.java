package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.util.AttributeSet;
import android.view.View;
import org.espdroid.app.R;

/** Four bars of one color, or a long meter that shows the whole scale. A missing reading never lights a segment. */
public final class SignalBars extends View {
    private final Paint brush = new Paint(Paint.ANTI_ALIAS_FLAG);
    private boolean simulated;
    private final SignalScale scale = new SignalScale(getContext());
    private final int idle = getContext().getColor(R.color.bar_idle);
    private int signal = -1;

    public SignalBars(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    void display(int value, boolean simulation) {
        if (value == signal && simulated == simulation) return;
        simulated = simulation;
        signal = value;
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        float density = getResources().getDisplayMetrics().density;
        boolean large = getWidth() > 40 * density;
        int count = large ? 25 : 4;
        float gap = (large ? 3 : 2) * density;
        float width = (getWidth() + gap) / count;
        float radius = density * (large ? 2 : 1);
        for (int i = 0; i < count; i++) {
            float high = large ? 0 : getHeight() * (count - i - 1) / (float) count;
            boolean on = i * 100 < signal * count;
            brush.setColor(!on ? idle : scale.color(large ? i * 100 / (count - 1) : 100, simulated));
            canvas.drawRoundRect(i * width, high, (i + 1) * width - gap, getHeight(), radius, radius, brush);
        }
    }
}

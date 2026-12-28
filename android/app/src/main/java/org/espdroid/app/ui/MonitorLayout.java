package org.espdroid.app.ui;

import android.content.Context;
import android.util.AttributeSet;
import android.widget.LinearLayout;

/** The same views and USB session stay in place during rotation. */
public final class MonitorLayout extends LinearLayout {
    public MonitorLayout(Context context, AttributeSet attrs) { super(context, attrs); }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        float dp = getResources().getDisplayMetrics().density;
        int available = MeasureSpec.getSize(widthSpec) - getPaddingLeft() - getPaddingRight();
        boolean wide = available >= 584 * dp;
        setOrientation(wide ? HORIZONTAL : VERTICAL);
        int gap = wide ? Math.round(22 * dp) : 0;
        int width = Math.min(Math.round(443 * dp), wide ? (available - gap) / 2 : available);
        for (int i = 0; i < 2; i++) {
            LayoutParams p = (LayoutParams) getChildAt(i).getLayoutParams();
            p.width = Math.max(1, width);
            p.leftMargin = i == 0 ? 0 : gap;
        }
        super.onMeasure(widthSpec, heightSpec);
    }
}

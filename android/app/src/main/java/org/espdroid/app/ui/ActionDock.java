package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.drawable.Drawable;
import android.util.AttributeSet;
import android.view.ViewGroup;
import android.widget.Button;

/** One group per thumb in landscape. In portrait the same buttons fit in two rows below the picture. */
public final class ActionDock extends ViewGroup {
    private final float density = getResources().getDisplayMetrics().density;
    private int gap;

    public ActionDock(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    private int dp(int value) {
        return Math.round(value * density);
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec);
        int height = MeasureSpec.getSize(heightSpec);
        setMeasuredDimension(width, height);
        boolean wide = width > height;
        int room = wide ? height - dp(110) : (height - width * 3 / 4) / 2 - dp(50);
        int rows = wide ? 3 : 2;
        gap = Math.max(0, Math.min(dp(14), (room - rows * dp(76)) / (rows - 1)));
        int column = Math.min(width / (wide ? 5 : 3), dp(100));
        int row = Math.max(dp(48), Math.min(dp(84), (room - gap * (rows - 1)) / rows));
        for (int i = 0; i < getChildCount(); i++) {
            Button key = (Button) getChildAt(i);
            Drawable icon = key.getCompoundDrawablesRelative()[1];
            int size = Math.max(dp(22), Math.min(icon.getIntrinsicWidth(),
                    row - key.getLineHeight() - key.getCompoundDrawablePadding() - dp(3)));
            if (icon.getBounds().width() != size) {
                icon.setBounds(0, 0, size, size);
                key.setCompoundDrawablesRelative(null, icon, null, null);
            }
            key.measure(MeasureSpec.makeMeasureSpec(column, MeasureSpec.EXACTLY),
                    MeasureSpec.makeMeasureSpec(row, MeasureSpec.EXACTLY));
        }
    }

    @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
        int width = right - left;
        int height = bottom - top;
        int w = getChildAt(0).getMeasuredWidth();
        int h = getChildAt(0).getMeasuredHeight();
        int inset = Math.max(w / 2, Math.min(dp(86), (width - height * 4 / 3) / 4));
        for (int i = 0; i < getChildCount(); i++) {
            int x;
            int y;
            if (width <= height) {
                int space = (height - width * 3 / 4) / 2;
                int start = height - Math.max(dp(50) + 2 * h + gap, (space + dp(46) + 2 * h + gap) / 2);
                x = (2 * (i % 3) + 1) * width / 6 - w / 2;
                y = start + (i / 3) * (h + gap);
            } else {
                x = (i < 3 ? inset : width - inset) - w / 2;
                y = (height - 3 * h - 2 * gap) / 2 + (i % 3) * (h + gap);
            }
            getChildAt(i).layout(x, y, x + w, y + h);
        }
    }
}

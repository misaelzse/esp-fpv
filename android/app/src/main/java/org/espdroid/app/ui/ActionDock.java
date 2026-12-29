package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.drawable.Drawable;
import android.util.AttributeSet;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import org.espdroid.app.R;
import org.espdroid.app.capture.Frame;

/** Two thumb arcs just inside the visible picture. Without video, keep the status message clear. */
public final class ActionDock extends ViewGroup {
    private final float density = getResources().getDisplayMetrics().density;
    private final Paint caption = new Paint(Paint.ANTI_ALIAS_FLAG);
    private boolean showing;
    private boolean fill;
    private int gap;

    public ActionDock(Context context, AttributeSet attrs) {
        super(context, attrs);
        caption.setColor(context.getColor(R.color.scrim));
    }

    void picture(boolean visible) {
        showing = visible;
        requestLayout();
    }

    void fill(boolean enabled) {
        fill = enabled;
        requestLayout();
    }

    private int dp(int value) {
        return Math.round(value * density);
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec);
        int height = MeasureSpec.getSize(heightSpec);
        setMeasuredDimension(width, height);
        boolean side = showing || width > height;
        int room = side ? height - dp(116) : (height - width * 3 / 4) / 2 - dp(50);
        if (showing && !fill) room = Math.min(room, Math.round(width / Frame.SHAPE) - dp(12));
        int rows = side ? 3 : 2;
        gap = Math.max(0, Math.min(dp(18), (room - rows * dp(76)) / (rows - 1)));
        int column = Math.min(width / (side ? 4 : 3), dp(showing ? 84 : 100));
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
        int margin = fill ? 0 : Math.max(0, Math.round((width - height * Frame.SHAPE) / 2));
        int inset = showing ? margin + w / 2 : Math.max(w / 2, Math.min(dp(86), margin / 2));
        for (int i = 0; i < getChildCount(); i++) {
            int x;
            int y;
            if (!showing && width <= height) {
                int space = (height - width * 3 / 4) / 2;
                int start = height - Math.max(dp(50) + 2 * h + gap, (space + dp(46) + 2 * h + gap) / 2);
                x = (2 * (i % 3) + 1) * width / 6 - w / 2;
                y = start + (i / 3) * (h + gap);
            } else {
                int arc = showing && i % 3 == 1 ? dp(10) : 0;
                x = (i < 3 ? inset + arc : width - inset - arc) - w / 2;
                y = (height - 3 * h - 2 * gap) / 2 + (i % 3) * (h + gap);
            }
            getChildAt(i).layout(x, y, x + w, y + h);
        }
    }

    @Override protected boolean drawChild(Canvas canvas, View child, long drawingTime) {
        // Follow each localized label, without painting over the rest of the frame.
        if (showing && child instanceof Button key && key.getLayout() != null) {
            int height = key.getLayout().getHeight();
            float half = Math.min(key.getWidth() / 2f, key.getLayout().getLineWidth(0) / 2 + dp(7));
            float x = key.getLeft() + key.getWidth() / 2f;
            float y = key.getTop() + key.getTotalPaddingTop();
            canvas.drawRoundRect(x - half, y - dp(1), x + half, y + height + dp(1), dp(10), dp(10), caption);
        }
        return super.drawChild(canvas, child, drawingTime);
    }
}

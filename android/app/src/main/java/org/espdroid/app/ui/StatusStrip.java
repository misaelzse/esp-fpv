package org.espdroid.app.ui;

import android.content.Context;
import android.util.AttributeSet;
import android.view.View;
import android.view.ViewGroup;
import org.espdroid.app.R;

/** The frequency drops to its own row on narrow windows and with larger system text. */
public final class StatusStrip extends ViewGroup {
    private boolean wrapped;

    public StatusStrip(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec);
        measureChildren(widthSpec, heightSpec);
        View close = findViewById(R.id.disconnect);
        View source = findViewById(R.id.source);
        View channel = findViewById(R.id.frequency);
        View rate = findViewById(R.id.levels);
        int padding = Math.round(10 * getResources().getDisplayMetrics().density);
        int available = width - close.getMeasuredWidth() - rate.getMeasuredWidth() - padding;
        if (source.getMeasuredWidth() > available) {
            source.measure(MeasureSpec.makeMeasureSpec(Math.max(0, available), MeasureSpec.AT_MOST),
                    MeasureSpec.makeMeasureSpec(close.getMeasuredHeight(), MeasureSpec.AT_MOST));
        }
        int side = Math.max(close.getMeasuredWidth() + source.getMeasuredWidth(), rate.getMeasuredWidth());
        wrapped = width < 2 * (side + padding) + channel.getMeasuredWidth();
        setMeasuredDimension(width, close.getMeasuredHeight() + (wrapped ? channel.getMeasuredHeight() : 0));
    }

    @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
        View close = findViewById(R.id.disconnect);
        View source = findViewById(R.id.source);
        View channel = findViewById(R.id.frequency);
        View rate = findViewById(R.id.levels);
        int width = right - left;
        int bar = close.getMeasuredHeight();
        position(close, 0, bar / 2);
        position(source, close.getMeasuredWidth(), bar / 2);
        position(rate, width - rate.getMeasuredWidth(), bar / 2);
        position(channel, (width - channel.getMeasuredWidth()) / 2,
                wrapped ? bar + channel.getMeasuredHeight() / 2 : bar / 2);
    }

    private static void position(View view, int x, int middle) {
        int top = middle - view.getMeasuredHeight() / 2;
        view.layout(x, top, x + view.getMeasuredWidth(), top + view.getMeasuredHeight());
    }
}

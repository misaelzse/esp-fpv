package org.espdroid.app.ui;

import android.content.Context;
import android.util.AttributeSet;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.espdroid.app.R;

/** A scrollable setup guide that responds to rotation without restarting the receiver. */
public final class WelcomeLayout extends LinearLayout {
    public WelcomeLayout(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    @Override protected void onFinishInflate() {
        super.onFinishInflate();
        step(R.id.antenna, 1, R.string.antenna_step);
        step(R.id.cable, 2, R.string.cable_step);
    }

    private void step(int id, int number, int instruction) {
        View row = findViewById(id);
        TextView label = row.findViewById(R.id.step_number);
        TextView body = row.findViewById(R.id.step_instruction);
        label.setText(getResources().getString(R.string.step_number, number));
        body.setText(instruction);
        row.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
        row.setContentDescription(getResources().getString(R.string.step_label, number, body.getText()));
        label.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        body.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec) - getPaddingLeft() - getPaddingRight();
        float density = getResources().getDisplayMetrics().density;
        boolean wide = width >= 540 * density;
        setOrientation(wide ? HORIZONTAL : VERTICAL);
        LayoutParams art = (LayoutParams) getChildAt(0).getLayoutParams();
        LayoutParams guide = (LayoutParams) getChildAt(1).getLayoutParams();
        guide.width = Math.round(Math.min(400 * density, wide ? width * .575f : width));
        art.width = wide ? Math.min(width - guide.width, Math.round(360 * density)) : guide.width;
        art.height = Math.round((wide ? 270 : 222) * density);
        art.setMarginEnd(wide ? Math.round(12 * density) : 0);
        if (wide) art.width -= art.getMarginEnd();
        super.onMeasure(widthSpec, heightSpec);
    }
}

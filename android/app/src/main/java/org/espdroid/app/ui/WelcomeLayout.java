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
        int height = MeasureSpec.getSize(heightSpec);
        if (height == 0) height = Math.round(getResources().getConfiguration().screenHeightDp * density);
        height -= getPaddingTop() + getPaddingBottom();
        boolean wide = width >= 540 * density || width >= 480 * density && width > height;
        setOrientation(wide ? HORIZONTAL : VERTICAL);
        LayoutParams art = (LayoutParams) getChildAt(0).getLayoutParams();
        LayoutParams guide = (LayoutParams) getChildAt(1).getLayoutParams();
        guide.width = Math.round(Math.min(400 * density, wide ? width * .575f : width));
        art.width = wide ? Math.min(width - guide.width, Math.round(360 * density)) : guide.width;
        art.setMarginEnd(wide ? Math.round(20 * density) : 0);
        art.width -= art.getMarginEnd();
        art.bottomMargin = wide ? 0 : Math.round(14 * density);
        // Give the guide its natural height before sizing the illustration.
        // The surrounding scroll view still handles large accessibility text.
        getChildAt(1).measure(MeasureSpec.makeMeasureSpec(guide.width, MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED));
        int room = wide ? height : height - getChildAt(1).getMeasuredHeight() - art.bottomMargin;
        art.height = Math.min(Math.round((wide ? 270 : 234) * density), Math.max(0, room));
        super.onMeasure(widthSpec, heightSpec);
    }
}

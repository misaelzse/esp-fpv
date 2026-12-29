package org.espdroid.app.ui;

import android.content.Context;
import android.util.AttributeSet;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.TextView;
import org.espdroid.app.R;
import org.espdroid.app.capture.Frame;

/** Use the space beside the video for the warning and timer whenever it is wide enough. */
public final class ViewerOverlay extends FrameLayout {
    private final float density = getResources().getDisplayMetrics().density;

    private boolean panel;
    private boolean fill;
    private int previewWidth;
    private int previewHeight;

    public ViewerOverlay(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    void panel(boolean visible) {
        panel = visible;
        findViewById(R.id.action_dock).setVisibility(visible ? INVISIBLE : VISIBLE);
        View quickFit = findViewById(R.id.quick_fit);
        if (quickFit.getVisibility() != GONE) quickFit.setVisibility(visible ? INVISIBLE : VISIBLE);
        requestLayout();
    }

    void setFill(boolean enabled) {
        fill = enabled;
        ((ActionDock) findViewById(R.id.action_dock)).fill(enabled);
        TextView quickFit = findViewById(R.id.quick_fit);
        quickFit.setText(fill ? R.string.fit_short : R.string.fill_short);
        quickFit.setContentDescription(getResources().getString(fill ? R.string.fit_picture : R.string.fill_picture));
        positionPicture();
    }

    void preview(int width, int height) {
        previewWidth = width;
        previewHeight = height;
        View controls = findViewById(R.id.controls);
        controls.animate().cancel();
        controls.setAlpha(width > 0 ? 0f : 1f);
        positionPicture();
    }

    // Keep the source unchanged for the recorder. Only the view receives a uniform scale.
    private void positionPicture() {
        float width = getWidth();
        float height = getHeight();
        if (width == 0 || height == 0) return;
        float boxWidth = previewWidth > 0 ? previewWidth : width;
        float boxHeight = previewHeight > 0 ? previewHeight : height;
        float frameWidth = Math.min(width, height * Frame.SHAPE);
        float frameHeight = frameWidth / Frame.SHAPE;
        // Show the exact final crop in the panel, even when its remaining area has a different shape.
        float reduced = Math.min(boxWidth / width, boxHeight / height);
        float scale = fill ? Math.max(width / frameWidth, height / frameHeight) * reduced
                : Math.min(boxWidth / frameWidth, boxHeight / frameHeight);
        View picture = findViewById(R.id.picture);
        picture.setTranslationX((boxWidth - width) / 2);
        picture.setTranslationY((boxHeight - height) / 2);
        picture.setScaleX(scale);
        picture.setScaleY(scale);
        if (previewWidth > 0 && fill) {
            float visible = reduced / scale;
            picture.setClipBounds(new android.graphics.Rect(
                    Math.round(width * (1 - visible) / 2), Math.round(height * (1 - visible) / 2),
                    Math.round(width * (1 + visible) / 2), Math.round(height * (1 + visible) / 2)));
        } else picture.setClipBounds(null);
    }

    private boolean hasShortcut() {
        return !panel && findViewById(R.id.controls).getVisibility() == VISIBLE
                && findViewById(R.id.quick_fit).getVisibility() == VISIBLE;
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec);
        int height = MeasureSpec.getSize(heightSpec);
        boolean wide = width > height;
        int margin = Math.round((width - height * Frame.SHAPE) / 2);
        TextView warning = findViewById(R.id.caution);
        boolean putAside = margin > 126 * density && height > 325 * density;
        if (hasShortcut() && width < 330 * density) putAside = true;
        String label = getResources().getString(putAside ? R.string.no_flight_vertical : R.string.no_flight);
        if (!label.contentEquals(warning.getText())) warning.setText(label);
        LayoutParams message = (LayoutParams) findViewById(R.id.message).getLayoutParams();
        message.width = Math.min(Math.round(360 * density),
                Math.max(Math.round(140 * density), width - Math.round((wide ? 212 : 40) * density)));
        message.topMargin = Math.round((wide ? 66 : 90) * density);
        message.bottomMargin = Math.round((wide ? 60 : 198) * density);
        super.onMeasure(widthSpec, heightSpec);
    }

    @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
        super.onLayout(changed, left, top, right, bottom);
        positionPicture();
        int margin = Math.round((getWidth() - getHeight() * Frame.SHAPE) / 2);
        int inset = Math.round(10 * density);
        TextView warning = findViewById(R.id.caution);
        if (margin > 126 * density && getHeight() > 325 * density && margin >= warning.getWidth() + inset) {
            warning.offsetLeftAndRight((margin - warning.getWidth()) / 2 - warning.getLeft());
        } else if (hasShortcut()) {
            warning.offsetLeftAndRight(inset - warning.getLeft());
        }
        View drive = findViewById(R.id.radio_actions);
        if (getWidth() > getHeight()) {
            int reserve = warning.getBottom() > getHeight() - inset * 2 && warning.getLeft() < drive.getRight()
                    && warning.getRight() > drive.getLeft() ? warning.getHeight() + inset : 0;
            View quickFit = findViewById(R.id.quick_fit);
            if (hasShortcut() && drive.getRight() > quickFit.getLeft()) {
                reserve = Math.max(reserve, quickFit.getHeight() + inset);
            }
            drive.offsetTopAndBottom(getHeight() - inset - reserve - drive.getHeight() - drive.getTop());
        }
        View clock = findViewById(R.id.record_clock);
        if (clock.getVisibility() == VISIBLE && getWidth() > getHeight()) {
            int rightInset = Math.max(inset, (margin - clock.getWidth()) / 2);
            int x = panel ? Math.max(Math.round(100 * density), margin) + inset
                    : getWidth() - rightInset - clock.getWidth();
            clock.offsetLeftAndRight(x - clock.getLeft());
            clock.offsetTopAndBottom(getHeight() - inset - clock.getHeight() - clock.getTop());
        }
    }
}

package org.espdroid.app.ui;

import android.annotation.SuppressLint;
import android.content.Context;
import android.util.AttributeSet;
import android.view.MotionEvent;
import android.widget.Button;
import java.util.function.Consumer;

/** Works only while a finger stays on it. A click from a screen reader does nothing, because it has no release. */
public final class HoldButton extends Button {
    private Consumer<Boolean> listener;

    public HoldButton(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    void onHold(Consumer<Boolean> next) {
        listener = next;
    }

    @Override public void setEnabled(boolean enabled) {
        super.setEnabled(enabled);
        setAlpha(enabled ? 1 : .4f);
        if (!enabled) hold(false);
    }

    @SuppressLint("ClickableViewAccessibility") /* a click has no release, so it must not arm */
    @Override public boolean onTouchEvent(MotionEvent event) {
        if (!isEnabled()) return false;
        int action = event.getActionMasked();
        boolean inside = event.getX() >= 0 && event.getY() >= 0 && event.getX() < getWidth() && event.getY() < getHeight();
        if (action == MotionEvent.ACTION_DOWN) hold(true);
        else if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL || !inside) hold(false);
        return true;
    }

    private void hold(boolean down) {
        if (down == isPressed()) return;
        setPressed(down);
        if (listener != null) listener.accept(down);
    }
}

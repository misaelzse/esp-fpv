package org.espdroid.app.ui;

import android.animation.ValueAnimator;
import android.os.Build;
import android.view.View;
import android.view.accessibility.AccessibilityManager;
import org.espdroid.app.R;

/** Visibility belongs to user interaction. A new FPS reading must never extend the timeout. */
final class OverlayControls {
    private static final int HIDE_MS = 5500;
    private final View controls;
    private final AccessibilityManager access;
    private boolean live;
    private boolean picking;
    private final Runnable hide = () -> {
        if (canFade()) visible(false);
    };

    OverlayControls(View screen) {
        controls = screen.findViewById(R.id.controls);
        access = controls.getContext().getSystemService(AccessibilityManager.class);
        screen.findViewById(R.id.picture).setOnClickListener(v -> {
            if (!live || picking) return;
            visible(controls.getVisibility() != View.VISIBLE);
        });
    }

    void video(boolean showing) {
        if (showing == live) return;
        live = showing;
        visible(true);
    }

    void picking(boolean open) {
        picking = open;
        schedule();
    }

    void reset() {
        live = false;
        picking = false;
        controls.removeCallbacks(hide);
        controls.animate().cancel();
        controls.setAlpha(1);
        controls.setVisibility(View.VISIBLE);
    }

    private boolean canFade() {
        return live && !picking && !access.isTouchExplorationEnabled() && controls.getVisibility() == View.VISIBLE;
    }

    void schedule() {
        controls.removeCallbacks(hide);
        if (!canFade()) return;
        int delay = Build.VERSION.SDK_INT >= 29
                ? access.getRecommendedTimeoutMillis(HIDE_MS, AccessibilityManager.FLAG_CONTENT_CONTROLS) : HIDE_MS;
        controls.postDelayed(hide, delay);
    }

    private void visible(boolean show) {
        controls.animate().cancel();
        controls.setVisibility(show ? View.VISIBLE : View.GONE);
        if (show && ValueAnimator.areAnimatorsEnabled()) {
            controls.setAlpha(0);
            controls.animate().alpha(1f).setDuration(130).start();
        } else {
            controls.setAlpha(1f);
        }
        schedule();
    }
}

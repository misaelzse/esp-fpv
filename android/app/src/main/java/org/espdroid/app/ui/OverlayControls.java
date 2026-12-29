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
    private final View quietSource;
    private final ActionDock dock;
    private final AccessibilityManager access;
    private boolean live;
    private boolean picking;
    private boolean driving;
    private final Runnable hide = () -> {
        if (canFade()) visible(false);
    };

    OverlayControls(View screen) {
        controls = screen.findViewById(R.id.controls);
        quietSource = screen.findViewById(R.id.quiet_source);
        dock = screen.findViewById(R.id.action_dock);
        access = controls.getContext().getSystemService(AccessibilityManager.class);
        screen.findViewById(R.id.picture).setOnClickListener(v -> {
            if (!live || picking || driving) return;
            visible(controls.getVisibility() != View.VISIBLE);
        });
    }

    void video(boolean showing) {
        if (showing == live) return;
        live = showing;
        dock.picture(showing);
        visible(true);
    }

    void picking(boolean open) {
        picking = open;
        schedule();
    }

    /** The sticks take the place of all the other controls. */
    void driving(boolean on) {
        if (driving == on) return;
        driving = on;
        visible(true);
    }

    void reset() {
        live = false;
        dock.picture(false);
        quietSource.setVisibility(View.GONE);
        driving = false;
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

    private void visible(boolean wanted) {
        boolean show = wanted && !driving;
        controls.animate().cancel();
        controls.setVisibility(show ? View.VISIBLE : View.GONE);
        quietSource.setVisibility(!show && live && !driving ? View.VISIBLE : View.GONE);
        if (show && ValueAnimator.areAnimatorsEnabled()) {
            controls.setAlpha(0);
            controls.animate().alpha(1f).setDuration(130).start();
        } else {
            controls.setAlpha(1f);
        }
        schedule();
    }
}

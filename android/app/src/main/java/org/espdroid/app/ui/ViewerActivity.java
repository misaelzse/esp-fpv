package org.espdroid.app.ui;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;
import java.io.IOException;
import java.util.Collections;
import org.espdroid.app.R;
import org.espdroid.app.demo.DemoReceiver;
import org.espdroid.app.receiver.Channel;
import org.espdroid.app.receiver.Link;
import org.espdroid.app.receiver.ReceiverKey;
import org.espdroid.app.receiver.ReceiverSession;
import org.espdroid.app.receiver.ReceiverState;
import org.espdroid.app.stream.Picture;
import org.espdroid.app.usb.BoardFinder;

/** A single activity keeps the receiver open while the phone turns. */
public final class ViewerActivity extends Activity implements BoardFinder.Listener {
    private BoardFinder finder;
    private ReceiverSession session;
    private ReceiverState state;
    private PictureView view;
    private View welcome;
    private ViewerOverlay screen;
    private TextView notice;
    private ViewerSheet picker;
    private OverlayControls overlay;
    private CaptureControls capture;
    private boolean simulation;
    private final Runnable hideNotice = () -> notice.setVisibility(View.GONE);

    @Override protected void onCreate(Bundle saved) {
        setTheme(ColorScheme.saved(this).theme);
        super.onCreate(saved);
        setContentView(R.layout.viewer);
        screen = findViewById(R.id.screen);
        welcome = findViewById(R.id.welcome);
        notice = findViewById(R.id.notice);
        view = findViewById(R.id.picture);
        picker = findViewById(R.id.picker);
        picker.setup(this::tune, this::closePicker);
        overlay = new OverlayControls(screen);
        finder = new BoardFinder(this, this);
        findViewById(R.id.connect).setOnClickListener(v -> finder.find(true));
        findViewById(R.id.demo).setOnClickListener(v ->
                begin(new DemoReceiver(SystemClock::elapsedRealtime, SystemClock::sleep)));
        findViewById(R.id.colors).setOnClickListener(v -> chooseColors());
        findViewById(R.id.disconnect).setOnClickListener(v -> end(0));
        findViewById(R.id.channel).setOnClickListener(v -> openPicker(ViewerSheet.Page.CHANNELS));
        findViewById(R.id.find).setOnClickListener(v -> openPicker(ViewerSheet.Page.FIND));
        findViewById(R.id.image).setOnClickListener(v -> openPicker(ViewerSheet.Page.IMAGE));
        findViewById(R.id.share).setOnClickListener(v -> openPicker(ViewerSheet.Page.SHARE));
        findViewById(R.id.scan).setOnClickListener(v -> scan());
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        fitControls();
        end(0);
    }

    @Override protected void onStart() {
        super.onStart();
        finder.start();
        if (UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(getIntent().getAction())) finder.find(false);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (session == null && UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(intent.getAction())) finder.find(false);
    }

    @Override protected void onStop() {
        finder.stop();
        if (session != null) end(0);
        super.onStop();
    }

    @Override public void onRequestPermissionsResult(int request, String[] names, int[] results) {
        super.onRequestPermissionsResult(request, names, results);
        picker.permissionAnswered(request);
    }

    @Override public void onUserInteraction() {
        super.onUserInteraction();
        overlay.schedule();
    }

    // Legacy dispatch for Android 8–12. Newer devices use the platform callback in onCreate.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override @SuppressWarnings("deprecation") public void onBackPressed() {
        back();
    }

    private void back() {
        if (picker.getVisibility() == View.VISIBLE) closePicker();
        else if (session != null) end(0);
        else finish();
    }

    @Override public void opened(Link link) {
        begin(link);
    }

    @Override public void failed(BoardFinder.Problem problem) {
        if (session == null) showProblem(StatusText.error(problem));
    }

    /** Only offered without a receiver, because new colors need a new screen and that would close it. */
    private void chooseColors() {
        ColorScheme[] schemes = ColorScheme.values();
        String[] names = new String[schemes.length];
        for (int i = 0; i < names.length; i++) names[i] = getString(schemes[i].label);
        new AlertDialog.Builder(this).setTitle(R.string.colors)
                .setSingleChoiceItems(names, ColorScheme.saved(this).ordinal(), (dialog, chosen) -> {
                    schemes[chosen].save(this);
                    dialog.dismiss();
                    recreate();
                }).show();
    }

    private void showProblem(int reason) {
        TextView problem = findViewById(R.id.problem);
        problem.setVisibility(reason == 0 ? View.GONE : View.VISIBLE);
        // The specific USB recovery step replaces the general one, including on short landscape screens.
        findViewById(R.id.cable).setVisibility(reason == 0 ? View.VISIBLE : View.GONE);
        if (reason != 0) {
            problem.setText(reason);
            problem.post(() -> problem.requestRectangleOnScreen(
                    new android.graphics.Rect(0, 0, problem.getWidth(), problem.getHeight())));
        }
    }

    private void begin(Link link) {
        if (session != null) end(0);
        // An old reader can still deliver rows while closing, so sessions never share a picture.
        Picture picture = new Picture();
        simulation = link instanceof DemoReceiver;
        capture = new CaptureControls(screen, picture, this::notifyResult);
        picker.begin(screen, picture);
        view.show(picture);
        SessionListener listener = new SessionListener();
        listener.owner = session = new ReceiverSession(link, picture, listener, SystemClock::elapsedRealtime);
        welcome.setVisibility(View.GONE);
        screen.setVisibility(View.VISIBLE);
        bars(false);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        display(new ReceiverState(ReceiverState.Phase.IDENTIFYING, "", 0, null, -1, Collections.emptyList(), 0));
        new Thread(session, "receiver").start();
    }

    private void end(int reason) {
        if (session != null) session.stop();
        if (capture != null) capture.close();
        session = null;
        capture = null;
        state = null;
        view.show(null);
        closePicker();
        picker.end();
        overlay.reset();
        notice.removeCallbacks(hideNotice);
        hideNotice.run();
        screen.setVisibility(View.GONE);
        welcome.setVisibility(View.VISIBLE);
        showProblem(reason);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        bars(true);
    }

    private void openPicker(ViewerSheet.Page page) {
        if (session == null || !canTune()) return;
        overlay.picking(true);
        screen.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        picker.open(page, state, simulation);
    }

    private void closePicker() {
        if (picker.getVisibility() != View.VISIBLE) return;
        screen.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        picker.close();
        overlay.picking(false);
    }

    private boolean canTune() {
        return state != null && state.target() == null &&
                (state.phase() == ReceiverState.Phase.SHOWING || state.phase() == ReceiverState.Phase.NO_VIDEO);
    }

    private void tune(Channel channel) {
        closePicker();
        if (session == null || !canTune() || state.channel().equals(channel.name())) return;
        session.tune(channel);
    }

    private void scan() {
        if (session == null || !canTune()) return;
        CaptureControls.enable(findViewById(R.id.scan), false);
        session.press(ReceiverKey.SCAN);
    }

    private void display(ReceiverState next) {
        ReceiverState previous = state;
        state = next;
        if (previous != null && previous.target() != null && next.target() == null
                && !previous.target().name().equals(next.channel())) notifyResult(R.string.tune_failed);
        boolean live = state.phase() == ReceiverState.Phase.SHOWING && state.target() == null;
        if (previous == null || state.signal() != previous.signal()) {
            ((SignalBars) findViewById(R.id.strength_bars)).display(state.signal());
            TextView strength = findViewById(R.id.strength);
            strength.setText(state.signal() < 0 ? getString(R.string.signal_missing)
                    : getString(R.string.signal_reading, state.signal()));
            strength.setContentDescription(FinderPanel.describe(this, state.signal()));
        }
        boolean changed = previous == null || previous.phase() != state.phase()
                || !java.util.Objects.equals(previous.target(), state.target());
        if (changed || previous.picturesPerSecond() != state.picturesPerSecond()) {
            TextView rate = findViewById(R.id.frame_rate);
            rate.setText(getString(R.string.frame_rate, state.picturesPerSecond()));
            rate.setContentDescription(getString(R.string.rate_label, state.picturesPerSecond()));
            rate.setVisibility(live && state.picturesPerSecond() > 0 ? View.VISIBLE : View.GONE);
        }
        if (changed) {
            TextView source = findViewById(R.id.source);
            source.setText(simulation ? R.string.simulation : live ? R.string.live : R.string.signal);
            source.setCompoundDrawablesRelativeWithIntrinsicBounds(
                    simulation || !live ? R.drawable.ic_test_source : R.drawable.ic_source, 0, 0, 0);
        }
        if (previous == null || !state.channel().equals(previous.channel()) || state.mhz() != previous.mhz()) {
            ((TextView) findViewById(R.id.frequency)).setText(StatusText.channel(getResources(), state));
        }
        if (!canTune() || (picker.previewing() && !live)) closePicker();
        else if (previous != null && previous.phase() == ReceiverState.Phase.SCANNING) {
            openPicker(ViewerSheet.Page.RESULTS);
        } else if (picker.getVisibility() == View.VISIBLE) picker.display(state);
        CaptureControls.enable(findViewById(R.id.find), canTune());
        CaptureControls.enable(findViewById(R.id.image), live);
        CaptureControls.enable(findViewById(R.id.scan), canTune());
        CaptureControls.enable(findViewById(R.id.channel), canTune());
        CaptureControls.enable(findViewById(R.id.share), canTune());
        capture.show(live);
        overlay.video(live);
        if (changed) message(StatusText.of(getResources(), state));
    }

    private void message(StatusText message) {
        int visibility = message == null ? View.GONE : View.VISIBLE;
        findViewById(R.id.message).setVisibility(visibility);
        // Never present a frozen frame as current after loss of signal.
        findViewById(R.id.mask).setVisibility(visibility);
        view.setVisibility(message == null ? View.VISIBLE : View.INVISIBLE);
        if (message == null) return;
        ((TextView) findViewById(R.id.status)).setText(message.title());
        ((TextView) findViewById(R.id.detail)).setText(message.detail());
        ((ImageView) findViewById(R.id.state_icon)).setImageResource(message.icon());
        findViewById(R.id.progress).setVisibility(message.waiting() ? View.VISIBLE : View.GONE);
    }

    private void notifyResult(int message) {
        notice.removeCallbacks(hideNotice);
        notice.setText(message);
        notice.setVisibility(View.VISIBLE);
        notice.postDelayed(hideNotice, 3200);
    }

    @SuppressWarnings("deprecation")
    private void fitControls() {
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        findViewById(android.R.id.content).setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            } else {
                v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
    }

    @SuppressWarnings("deprecation")
    private void bars(boolean show) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController insets = getWindow().getInsetsController();
            if (insets == null) return;
            insets.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (show) insets.show(WindowInsets.Type.systemBars());
            else insets.hide(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(show ? 0 : View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    /** Callbacks from a replaced session do not belong to the current screen. */
    private final class SessionListener implements ReceiverSession.Listener {
        ReceiverSession owner;

        @Override public void changed(ReceiverState next) {
            runOnUiThread(() -> {
                if (session == owner) display(next);
            });
        }

        @Override public void ended(IOException error) {
            runOnUiThread(() -> {
                if (session == owner) end(error == null ? 0 : R.string.connection_lost);
            });
        }
    }
}

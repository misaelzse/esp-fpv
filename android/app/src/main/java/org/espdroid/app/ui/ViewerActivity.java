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
import org.espdroid.app.boards.Boards;
import org.espdroid.app.demo.DemoControl;
import org.espdroid.app.demo.DemoReceiver;
import org.espdroid.app.demo.DemoMonitor;
import org.espdroid.app.monitor.MonitorSession;
import org.espdroid.app.receiver.Channel;
import org.espdroid.app.receiver.Link;
import org.espdroid.app.receiver.ReceiverKey;
import org.espdroid.app.receiver.ReceiverSession;
import org.espdroid.app.receiver.ReceiverState;
import org.espdroid.app.stream.Picture;
import org.espdroid.app.usb.BoardFinder;

/** A single activity keeps the boards open while the phone turns. */
public final class ViewerActivity extends Activity implements BoardFinder.Listener {
    private static final float VIDEO_REFRESH_HZ = 60; /* the video has at most 60 fields per second */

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
    private ControlDeck control;
    private MonitorPanel monitor;
    private boolean trying;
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
        control = new ControlDeck(findViewById(R.id.control), this::leaveControl);
        monitor = new MonitorPanel(findViewById(R.id.monitor_panel), findViewById(R.id.monitor_badge), this::monitorEnded);
        findViewById(R.id.monitor_badge).setOnClickListener(v -> openMonitor());
        findViewById(R.id.monitor_return).setOnClickListener(v -> closeMonitor());
        findViewById(R.id.monitor_tx).setOnClickListener(v -> openControl());
        findViewById(R.id.monitor_disconnect).setOnClickListener(v -> monitorEnded(MonitorSession.Phase.CLOSED));
        finder = new BoardFinder(this, this);
        findViewById(R.id.connect).setOnClickListener(v -> finder.find(true));
        findViewById(R.id.demo).setOnClickListener(v -> chooseDemo());
        findViewById(R.id.drive).setOnClickListener(v -> openControl());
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
        if (UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(intent.getAction())) finder.find(false);
    }

    @Override protected void onStop() {
        finder.stop();
        if (working()) end(0);
        super.onStop();
    }

    /** Nobody is in control while another window has the touches. */
    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (!focused) control.stop();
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
        else if (monitor.showing()) {
            if (session != null) closeMonitor();
            else end(0);
        }
        else if (control.isOpen()) leaveControl();
        else if (working()) end(0);
        else finish();
    }

    private boolean working() {
        return session != null || control.ready() || monitor.ready();
    }

    @Override public void identifying() {
        if (working()) return;
        showProblem(0);
        findViewById(R.id.connect).setEnabled(false);
        ((TextView) findViewById(R.id.connect)).setText(R.string.identifying);
    }

    /** A board that arrives while another one works joins it, unless that one does the same. */
    @Override public void opened(Boards boards) {
        restoreConnect();
        boolean demo = boards.video() instanceof DemoReceiver || boards.control() instanceof DemoControl
                || boards.monitor() instanceof DemoMonitor;
        if (working() && demo != trying) {
            boards.close();
            return;
        }
        trying = demo;
        if (boards.control() != null) control.connect(boards.control(), false);
        if (boards.tx8266() != null) control.connect(boards.tx8266(), true);
        if (boards.monitor() != null) monitor.connect(boards.monitor());
        if (boards.video() != null) {
            if (session == null) {
                closeMonitor();
                begin(boards.video());
            } else boards.video().close();
        } else if (session == null && !control.isOpen()) begin(null);
        findViewById(R.id.drive).setVisibility(control.ready() ? View.VISIBLE : View.GONE);
    }

    @Override public void failed(BoardFinder.Problem problem) {
        restoreConnect();
        if (!working()) showProblem(StatusText.error(problem));
    }

    private void restoreConnect() {
        findViewById(R.id.connect).setEnabled(true);
        ((TextView) findViewById(R.id.connect)).setText(R.string.connect);
    }

    private void chooseDemo() {
        String[] choices = {getString(R.string.demo_video), getString(R.string.demo_control),
                getString(R.string.demo_both), getString(R.string.radio_demo)};
        new AlertDialog.Builder(this).setTitle(R.string.demo).setItems(choices, (dialog, chosen) -> {
            if (chosen == 3) opened(new Boards(null, null, new DemoMonitor(), null));
            else opened(new Boards(
                    chosen == 1 ? null : new DemoReceiver(SystemClock::elapsedRealtime, SystemClock::sleep),
                    chosen == 0 ? null : new DemoControl(SystemClock::elapsedRealtime, SystemClock::sleep)));
        }).show();
    }

    private void openMonitor() {
        if (!monitor.ready() || control.isOpen()) return;
        closePicker();
        screen.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        overlay.picking(true);
        monitor.present(session != null, control.ready());
    }

    private void closeMonitor() {
        if (!monitor.showing()) return;
        monitor.hide();
        screen.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        overlay.picking(false);
    }

    private void monitorEnded(MonitorSession.Phase reason) {
        closeMonitor();
        monitor.disconnect();
        int message = switch (reason) {
            case CLOSED -> 0;
            case UNPAIRED -> R.string.radio_no_profile;
            case FINISHED -> R.string.radio_end;
            default -> R.string.radio_lost;
        };
        if (session == null && !control.ready()) end(message);
        else {
            if (session == null && !control.isOpen()) openControl();
            if (message != 0) notifyResult(message);
        }
    }

    private void openControl() {
        if (!control.ready()) return;
        closeMonitor();
        closePicker();
        overlay.driving(true);
        findViewById(R.id.caution).setVisibility(View.GONE);
        control.open(session == null);
    }

    /** Back to the video, or to the start without it. */
    private void leaveControl() {
        if (session == null && !monitor.ready()) {
            end(0);
            return;
        }
        control.close();
        overlay.driving(false);
        if (session == null) openMonitor();
        findViewById(R.id.caution).setVisibility(View.VISIBLE);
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

    /** Null without a video board. Then only the control screen opens. */
    private void begin(Link link) {
        welcome.setVisibility(View.GONE);
        bars(false);
        if (link == null) {
            if (monitor.ready()) openMonitor();
            else openControl();
            return;
        }
        // An old reader can still deliver rows while closing, so sessions never share a picture.
        Picture picture = new Picture();
        simulation = link instanceof DemoReceiver;
        capture = new CaptureControls(screen, picture, this::notifyResult);
        picker.begin(screen, picture, size -> session.resize(size));
        view.show(picture);
        SessionListener listener = new SessionListener();
        listener.owner = session = new ReceiverSession(link, picture, listener, SystemClock::elapsedRealtime);
        screen.setVisibility(View.VISIBLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        refreshRate(VIDEO_REFRESH_HZ);
        display(new ReceiverState(ReceiverState.Phase.IDENTIFYING, "", 0, null, -1, Collections.emptyList(), 0, ""));
        new Thread(session, "receiver").start();
        if (control.isOpen()) openControl(); // the video arrives behind the sticks, without stopping them
    }

    private void end(int reason) {
        if (session != null) session.stop();
        if (capture != null) capture.close();
        trying = false;
        closeMonitor();
        monitor.disconnect();
        control.disconnect();
        session = null;
        capture = null;
        state = null;
        view.show(null);
        closePicker();
        picker.end();
        overlay.reset();
        findViewById(R.id.caution).setVisibility(View.VISIBLE);
        notice.removeCallbacks(hideNotice);
        hideNotice.run();
        screen.setVisibility(View.GONE);
        welcome.setVisibility(View.VISIBLE);
        showProblem(reason);
        restoreConnect(); // a search that is cut short never answers
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        refreshRate(0);
        bars(true);
    }

    /** A wish for the whole screen. A faster one would only use more battery. 0 leaves the choice to the phone. */
    private void refreshRate(float hertz) {
        WindowManager.LayoutParams attributes = getWindow().getAttributes();
        attributes.preferredRefreshRate = hertz;
        getWindow().setAttributes(attributes);
    }

    private void openPicker(ViewerSheet.Page page) {
        if (session == null || !canTune() || monitor.showing() || control.isOpen()) return;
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
            ((SignalBars) findViewById(R.id.strength_bars)).display(state.signal(), simulation);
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
            for (int id : new int[] {R.id.source, R.id.quiet_source}) {
                TextView source = findViewById(id);
                source.setText(simulation ? R.string.simulation : live ? R.string.live : R.string.signal);
                source.setCompoundDrawablesRelativeWithIntrinsicBounds(
                        simulation || !live ? R.drawable.ic_test_source : R.drawable.ic_source, 0, 0, 0);
            }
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
                if (session != owner) return;
                if (!monitor.ready() || control.isOpen()) {
                    end(error == null ? 0 : R.string.connection_lost);
                    return;
                }
                // Losing video need not discard a separate passive receiver.
                if (capture != null) capture.close();
                capture = null;
                session = null;
                state = null;
                view.show(null);
                closePicker();
                picker.end();
                overlay.reset();
                screen.setVisibility(View.GONE);
                openMonitor();
                if (error != null) notifyResult(R.string.connection_lost);
            });
        }
    }
}

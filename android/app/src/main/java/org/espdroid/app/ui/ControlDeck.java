package org.espdroid.app.ui;

import android.content.res.Resources;
import android.os.SystemClock;
import android.view.View;
import android.widget.CheckBox;
import android.widget.TextView;
import org.espdroid.app.R;
import org.espdroid.app.control.ArmBlock;
import org.espdroid.app.control.ControlBoard;
import org.espdroid.app.control.ControlEnd;
import org.espdroid.app.control.ControlSession;
import org.espdroid.app.control.ControlState;
import org.espdroid.app.control.DroneReading;
import org.espdroid.app.control.Sticks;
import org.espdroid.app.demo.DemoControl;
import org.espdroid.app.receiver.Link;

/** The control screen, alone or over the video. It transmits nothing until the person confirms the safety check. */
final class ControlDeck {
    private static final int BEAT_MS = 50;

    private final View panel;
    private final Runnable left;
    private final StickPad leftStick;
    private final StickPad rightStick;
    private final HoldButton arm;
    private final TextView mode;
    private final CheckBox safe;
    private ControlBoard board;
    private ControlSession session;
    private boolean alone;
    private boolean horizon;
    private final double[] thumbs = {0, -1, 0, 0}; /* x and y of the left one, then of the right one */
    private final Runnable beat = this::beat;

    /** `left` runs when the person closes the screen. */
    ControlDeck(View panel, Runnable left) {
        this.panel = panel;
        this.left = left;
        leftStick = panel.findViewById(R.id.left_stick);
        rightStick = panel.findViewById(R.id.right_stick);
        arm = panel.findViewById(R.id.arm);
        mode = panel.findViewById(R.id.mode);
        safe = panel.findViewById(R.id.safe);
        leftStick.onMove((x, y) -> move(0, x, y));
        rightStick.onMove((x, y) -> move(2, x, y));
        arm.onHold(down -> {
            if (session != null) session.press(down);
        });
        mode.setOnClickListener(v -> horizon(!horizon));
        safe.setOnCheckedChangeListener((v, checked) ->
                CaptureControls.enable(panel.findViewById(R.id.start_control), checked));
        panel.findViewById(R.id.start_control).setOnClickListener(v -> begin());
        panel.findViewById(R.id.stop_control).setOnClickListener(v -> stop());
        panel.findViewById(R.id.leave_control).setOnClickListener(v -> left.run());
        panel.findViewById(R.id.cancel_control).setOnClickListener(v -> left.run());
    }

    boolean ready() {
        return board != null;
    }

    boolean isOpen() {
        return panel.getVisibility() == View.VISIBLE;
    }

    void connect(Link link) {
        panel.findViewById(R.id.control_simulation).setVisibility(link instanceof DemoControl ? View.VISIBLE : View.GONE);
        board = new ControlBoard(link, SystemClock::elapsedRealtime);
    }

    /** Lets the board go. */
    void disconnect() {
        close();
        if (board != null) board.close();
        board = null;
    }

    /**
     * Without video the screen has its own background and shows the attitude of the drone. A screen that is already open
     * only changes that, and its session goes on.
     */
    void open(boolean withoutVideo) {
        alone = withoutVideo;
        panel.setBackgroundResource(alone ? R.color.background : 0);
        ((TextView) panel.findViewById(R.id.control_note)).setText(alone ? R.string.control_help
                : R.string.control_help_video);
        if (isOpen()) {
            running(session != null);
            return;
        }
        panel.setVisibility(View.VISIBLE);
        prepare(0);
    }

    void close() {
        stop();
        panel.setVisibility(View.GONE);
    }

    /** Ends the session. The drone sees its radio go away, exactly as with a radio that is turned off. */
    void stop() {
        if (session == null) return;
        session.stop();
        prepare(0);
    }

    /** Every session needs a new confirmation. */
    private void prepare(int reason) {
        session = null;
        panel.removeCallbacks(beat);
        panel.setKeepScreenOn(false);
        safe.setChecked(false);
        CaptureControls.enable(panel.findViewById(R.id.start_control), false);
        TextView problem = panel.findViewById(R.id.control_problem);
        problem.setVisibility(reason == 0 ? View.GONE : View.VISIBLE);
        if (reason != 0) problem.setText(reason);
        running(false);
    }

    private void running(boolean on) {
        panel.findViewById(R.id.control_setup).setVisibility(on ? View.GONE : View.VISIBLE);
        int shown = on ? View.VISIBLE : View.GONE;
        for (int id : new int[] {R.id.left_stick, R.id.right_stick, R.id.control_keys, R.id.hint, R.id.reading}) {
            panel.findViewById(id).setVisibility(shown);
        }
        panel.findViewById(R.id.attitude).setVisibility(on && alone ? View.VISIBLE : View.GONE);
    }

    private void begin() {
        if (board == null || session != null || !safe.isChecked()) return;
        horizon = false;
        SessionListener listener = new SessionListener();
        listener.owner = session = board.begin(listener);
        horizon(false);
        running(true);
        panel.setKeepScreenOn(true);
        display(new ControlState(ControlState.Phase.CONNECTING, DroneReading.NONE, ArmBlock.NO_LINK, ControlState.Arm.OFF, false));
        beat();
    }

    /** Proves to the session that this screen still responds. */
    private void beat() {
        if (session == null) return;
        session.screenAlive();
        panel.postDelayed(beat, BEAT_MS);
    }

    private void move(int first, double x, double y) {
        thumbs[first] = x;
        thumbs[first + 1] = y;
        if (session != null) session.move(new Sticks(thumbs[2], thumbs[3], thumbs[0], (thumbs[1] + 1) / 2));
    }

    private void horizon(boolean on) {
        horizon = on;
        mode.setText(on ? R.string.mode_horizon : R.string.mode_angle);
        if (session != null) session.horizon(on);
    }

    private void display(ControlState state) {
        Resources text = panel.getResources();
        boolean linked = state.phase() == ControlState.Phase.CONTROLLING;
        boolean armed = state.drone().status() == DroneReading.Status.ARMED;
        TextView values = panel.findViewById(R.id.drone_values);
        values.setText(ControlText.reading(text, state.drone()));
        TextView status = panel.findViewById(R.id.drone_status);
        status.setText(ControlText.status(state.drone().status()));
        status.setTextColor(panel.getContext().getColor(armed ? R.color.warning : R.color.quiet));
        status.setVisibility(state.drone().connected() ? View.VISIBLE : View.GONE);
        setText(panel.findViewById(R.id.hint), text.getString(ControlText.hint(state)));
        leftStick.setEnabled(linked);
        rightStick.setEnabled(linked);
        arm.setEnabled(linked);
        CaptureControls.enable(mode, linked);
        arm.setText(state.arm() == ControlState.Arm.ON ? R.string.arm_active : R.string.arm);
        ((AttitudeView) panel.findViewById(R.id.attitude)).display(state.drone().attitude());
    }

    /** A screen reader repeats the text at every change, so only real ones count. */
    private static void setText(TextView view, String text) {
        if (!text.contentEquals(view.getText())) view.setText(text);
    }

    /** Callbacks from a replaced session do not belong to the current screen. */
    private final class SessionListener implements ControlSession.Listener {
        ControlSession owner;

        @Override public void changed(ControlState state) {
            panel.post(() -> {
                if (session == owner) display(state);
            });
        }

        @Override public void ended(ControlEnd reason) {
            panel.post(() -> {
                if (session == owner) prepare(ControlText.end(reason));
            });
        }
    }
}

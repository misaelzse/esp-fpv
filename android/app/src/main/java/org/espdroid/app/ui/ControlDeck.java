package org.espdroid.app.ui;

import android.app.AlertDialog;
import android.content.res.Resources;
import android.widget.Toast;
import org.espdroid.app.control.BenchProfile;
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
    private ControlBoard c3, esp8266;
    private boolean experimental, checking, demo, profiled, empty;
    private AlertDialog pairing;
    private int setupId;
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
        panel.findViewById(R.id.tx_pair).setOnClickListener(v -> {
            if (checking || profiled || board == null || session != null || !isOpen()) return;
            if (empty) {
                if (pairing == null || !pairing.isShowing())
                    pairing = LinkDialog.show(panel, experimental, this::setup);
            } else setup(null);
        });
        panel.findViewById(R.id.switch_tx).setOnClickListener(v -> {
            if (session != null || checking || c3 == null || esp8266 == null) return;
            choose(!experimental);
            checkProfile();
        });
        arm.onHold(down -> {
            if (experimental) return;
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

    void connect(Link link, boolean is8266) {
        if ((is8266 ? esp8266 : c3) != null) {
            link.close();
            return;
        }
        ControlBoard added = new ControlBoard(link, SystemClock::elapsedRealtime, is8266);
        if (is8266) esp8266 = added;
        else {
            c3 = added;
            demo = link instanceof DemoControl;
            panel.findViewById(R.id.control_simulation).setVisibility(link instanceof DemoControl ? View.VISIBLE : View.GONE);
        }
        if (board == null) choose(is8266);
        else details();
    }

    private void choose(boolean is8266) {
        experimental = is8266;
        board = is8266 ? esp8266 : c3;
        details();
    }

    private void details() {
        ((TextView) panel.findViewById(R.id.tx_title)).setText(experimental ? R.string.tx_8266 : R.string.tx_c3);
        ((TextView) panel.findViewById(R.id.control_note)).setText(experimental ? R.string.tx_experimental
                : alone ? R.string.control_help : R.string.control_help_video);
        TextView change = panel.findViewById(R.id.switch_tx);
        change.setVisibility(c3 != null && esp8266 != null ? View.VISIBLE : View.GONE);
        change.setText(experimental ? R.string.use_c3 : R.string.use_8266);
        arm.setVisibility(experimental ? View.GONE : View.VISIBLE);
    }

    private void checkProfile() {
        empty = false;
        profiled = demo && !experimental;
        if (profiled) {
            prepare(0);
            busy(false);
        } else setup(null);
    }

    private void busy(boolean value) {
        checking = value;
        safe.setEnabled(!value && profiled);
        safe.setVisibility(profiled ? View.VISIBLE : View.GONE);
        panel.findViewById(R.id.start_control).setVisibility(profiled ? View.VISIBLE : View.GONE);
        panel.findViewById(R.id.switch_tx).setEnabled(!value);
        TextView pair = panel.findViewById(R.id.tx_pair);
        panel.findViewById(R.id.tx_stored).setVisibility(profiled && (!demo || experimental)
                ? View.VISIBLE : View.GONE);
        pair.setVisibility(profiled ? View.GONE : View.VISIBLE);
        pair.setEnabled(!value && !profiled);
        pair.setText(value ? R.string.tx_busy : empty ? R.string.tx_pair : R.string.link_retry);
    }

    private void setup(char[] phrase) {
        if (!isOpen() || session != null || checking || board == null || profiled) {
            if (phrase != null) java.util.Arrays.fill(phrase, '\0');
            return;
        }
        int owner = ++setupId;
        prepare(0);
        busy(true);
        board.setup(phrase, result -> panel.post(() -> {
            if (owner != setupId || !isOpen()) return;
            empty = result == BenchProfile.Result.EMPTY || result == BenchProfile.Result.DENIED;
            profiled = result == BenchProfile.Result.EXISTS || result == BenchProfile.Result.SAVED;
            busy(false);
            switch (result) {
                case EMPTY -> { /* A tap on Link opens the prompt. */ }
                case ERROR -> prepare(R.string.end_connection);
                case DENIED -> prepare(experimental ? R.string.tx_denied : R.string.link_failed);
                case EXISTS, SAVED -> {
                    if (phrase == null) return;
                    int message = result == BenchProfile.Result.EXISTS ? R.string.tx_exists
                            : experimental ? R.string.tx_saved : R.string.link_ready;
                    Toast.makeText(panel.getContext(), message, Toast.LENGTH_LONG).show();
                }
            }
        }));
    }

    /** Lets the board go. */
    void disconnect() {
        close();
        if (c3 != null) c3.close();
        if (esp8266 != null) esp8266.close();
        board = c3 = esp8266 = null;
    }

    /**
     * Without video the screen has its own background and shows the attitude of the drone. A screen that is already open
     * only changes that, and its session goes on.
     */
    void open(boolean withoutVideo) {
        alone = withoutVideo;
        panel.setBackgroundResource(alone ? R.color.background : 0);
        details();
        if (isOpen()) {
            running(session != null);
            return;
        }
        panel.setVisibility(View.VISIBLE);
        checkProfile();
    }

    void close() {
        setupId++;
        if (pairing != null) pairing.dismiss();
        busy(false);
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
        if (board == null || session != null || checking || !profiled || !safe.isChecked()) return;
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
        setText(panel.findViewById(R.id.hint), text.getString(experimental && linked ? R.string.tx_on : ControlText.hint(state)));
        leftStick.setEnabled(linked);
        rightStick.setEnabled(linked);
        arm.setEnabled(linked && !experimental);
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

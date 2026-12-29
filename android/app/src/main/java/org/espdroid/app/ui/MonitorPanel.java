package org.espdroid.app.ui;

import android.content.res.Resources;
import android.app.AlertDialog;
import android.os.SystemClock;
import android.view.View;
import android.widget.TextView;
import java.util.Arrays;
import java.util.function.Consumer;
import org.espdroid.app.R;
import org.espdroid.app.demo.DemoMonitor;
import org.espdroid.app.monitor.MonitorSession;
import org.espdroid.app.monitor.RadioData;
import org.espdroid.app.receiver.Link;

/** Same C6 connection in the detailed view and the small video overlay. */
final class MonitorPanel {
    private final View root;
    private final TextView badge;
    private final Resources text;
    private final RadioPicture picture;
    private final Consumer<MonitorSession.Phase> ended;
    private MonitorSession session;
    private AlertDialog pairing;
    private long nextDetails;
    private int[] previous;
    private boolean initialized, demo;
    private final Runnable frame = this::paint;
    private static final int[] READINGS = {R.id.monitor_switches, R.id.monitor_axes, R.id.monitor_meters, R.id.monitor_count};
    private static final int[] SWITCHES = {R.id.monitor_sa, R.id.monitor_sb, R.id.monitor_sc, R.id.monitor_sd};

    MonitorPanel(View root, TextView badge, Consumer<MonitorSession.Phase> ended) {
        this.root = root;
        this.badge = badge;
        text = root.getResources();
        picture = root.findViewById(R.id.monitor_sticks);
        this.ended = ended;
        root.findViewById(R.id.monitor_pair).setOnClickListener(v -> {
            if (!showing() || session == null || !session.needsProfile()) return;
            if (pairing == null || !pairing.isShowing()) pairing = LinkDialog.show(root, false, session::submit);
        });
    }

    boolean ready() { return session != null; }
    boolean showing() { return root.getVisibility() == View.VISIBLE; }

    void connect(Link link) {
        if (ready()) {
            link.close();
            return;
        }
        demo = link instanceof DemoMonitor;
        set(R.id.monitor_title, text.getString(demo ? R.string.radio_demo_tag : R.string.radio_c6));
        set(R.id.monitor_hint, text.getString(demo ? R.string.simulation : R.string.radio_hint));
        MonitorSession[] owner = new MonitorSession[1];
        owner[0] = new MonitorSession(link, SystemClock::elapsedRealtime, reason -> root.post(() -> {
            if (session == owner[0]) ended.accept(reason);
        }), !demo);
        session = owner[0];
        nextDetails = 0;
        badge.setVisibility(View.VISIBLE);
        new Thread(session, "radio-monitor").start();
        paint();
    }

    void present(boolean withVideo, boolean withControl) {
        if (!ready()) return;
        root.findViewById(R.id.monitor_tx).setVisibility(withControl ? View.VISIBLE : View.GONE);
        root.findViewById(R.id.monitor_return).setVisibility(withVideo ? View.VISIBLE : View.GONE);
        root.findViewById(R.id.monitor_disconnect).setVisibility(View.VISIBLE);
        root.setKeepScreenOn(true);
        root.setVisibility(View.VISIBLE);
        root.removeCallbacks(frame);
        nextDetails = 0;
        previous = null;
        initialized = false;
        paint();
    }

    void hide() {
        if (pairing != null) pairing.dismiss();
        pairing = null;
        root.setVisibility(View.GONE);
        root.setKeepScreenOn(false);
    }

    void disconnect() {
        if (session != null) session.stop();
        session = null;
        root.removeCallbacks(frame);
        previous = null;
        picture.display(null);
        badge.setVisibility(View.GONE);
        hide();
    }

    private void set(int id, String value) {
        TextView t = root.findViewById(id);
        if (!value.contentEquals(t.getText())) t.setText(value);
    }

    private String age(long ms) {
        if (ms < 0) return "—";
        return ms < 1000 ? text.getString(R.string.radio_recent) : text.getString(R.string.radio_ago, ms / 1000);
    }

    private void paint() {
        if (!ready()) return;
        RadioData.Reading r = session.read();
        long now = SystemClock.elapsedRealtime();
        if (showing()) {
            picture.display(r.channels());
            if (!initialized || !Arrays.equals(previous, r.channels())) {
                initialized = true;
                previous = r.channels();
                for (int i = 0; i < 4; i++) {
                    int us = previous == null ? 0 : previous[4 + i];
                    String state = us == 0 ? "—" : us < 1244 ? "↓" : us > 1756 ? "↑" : "●";
                    set(SWITCHES[i], "S" + (char)('A' + i) + "  " + state + "\n" + (us == 0 ? "—" : us + " µs"));
                }
                set(R.id.monitor_axes, previous == null ? "—" : text.getString(R.string.radio_channels,
                        previous[0], previous[1], previous[2], previous[3]));
            }
        }
        if (now >= nextDetails) {
            nextDetails = now + 90;
            boolean setup = session.needsProfile();
            root.findViewById(R.id.monitor_pair).setVisibility(setup ? View.VISIBLE : View.GONE);
            for (int id : READINGS) root.findViewById(id).setVisibility(setup ? View.GONE : View.VISIBLE);
            set(R.id.monitor_hint, text.getString(setup ? R.string.link_help : demo ? R.string.simulation : R.string.radio_hint));
            int key = setup ? (session.phase() == MonitorSession.Phase.RETRY ? R.string.link_failed : R.string.link_needed)
                    : session.phase() != MonitorSession.Phase.STREAM ? R.string.radio_checking
                    : r.channels() == null ? R.string.radio_wait : r.ratio() == 1 ? R.string.radio_none
                    : r.mismatch() ? R.string.radio_match : r.response() ? R.string.radio_good : R.string.radio_air;
            String quality = r.quality() < 0 ? "—" : r.quality() + " %";
            String state = text.getString(key);
            String mini = r.response() && !r.mismatch()
                    ? "C6 · " + quality + (r.mode().isEmpty() ? "" : "\n" + r.mode() + " · " + age(r.modeAge())) : state;
            if (!mini.contentEquals(badge.getText())) badge.setText(mini);
            if (showing()) {
                set(R.id.monitor_status, state);
                set(R.id.monitor_summary, setup ? text.getString(R.string.tx_phrase)
                        : session.phase() == MonitorSession.Phase.STREAM && r.channels() == null
                        ? text.getString(R.string.link_ready) : text.getString(R.string.radio_and_drone));
                set(R.id.monitor_signal, quality);
                set(R.id.monitor_signal_age, r.ratio() > 1 ? "1:" + r.ratio() : "—");
                set(R.id.monitor_mode, r.mode().isEmpty() ? "—" : r.mode());
                set(R.id.monitor_mode_age, age(r.modeAge()));
                set(R.id.monitor_power, r.centivolts() < 0 ? "—" : text.getString(R.string.radio_voltage, r.centivolts() / 100.));
                set(R.id.monitor_power_age, age(r.batteryAge()));
                set(R.id.monitor_count, text.getString(R.string.radio_count, r.readings(), r.replies(), r.crsf()));
            }
        }
        // USB readings arrive at up to 250 Hz. Poll once per display interval.
        // Scheduling against elapsed time also avoids chains of same-frame callbacks.
        root.postDelayed(frame, showing() && r.channels() != null ? 16 : 90);
    }
}

package org.espdroid.app.ui;

import android.content.Context;
import android.util.AttributeSet;
import android.widget.LinearLayout;
import android.widget.Switch;
import android.widget.TextView;
import org.espdroid.app.R;
import org.espdroid.app.finder.DroneFinder;

/** Relative level on the selected channel. Sound needs a separate explicit tap on every visit. */
public final class FinderPanel extends LinearLayout {
    private final DroneFinder finder = new DroneFinder();
    private Switch tone;
    private TextView hint;
    private final Runnable checkAudio = new Runnable() {
        @Override public void run() {
            if (!tone.isChecked() || !finder.running()) return;
            if (finder.silent()) {
                tone.setChecked(false);
                hint.setText(R.string.finder_silent);
            } else {
                postDelayed(this, 300);
            }
        }
    };
    private final SignalScale scale = new SignalScale(getContext());
    private int strength = -1;

    public FinderPanel(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    @Override protected void onFinishInflate() {
        super.onFinishInflate();
        tone = findViewById(R.id.tone);
        hint = findViewById(R.id.find_hint);
        tone.setOnCheckedChangeListener((button, enabled) -> {
            removeCallbacks(checkAudio);
            if (enabled && isShown()) {
                hint.setText(R.string.finder_hint);
                finder.hear(strength);
                finder.start();
                postDelayed(checkAudio, 300);
            } else finder.stop();
        });
    }

    void display(int signal, boolean simulation) {
        strength = signal;
        TextView label = findViewById(R.id.find_caption);
        label.setText(simulation ? R.string.simulation_signal : R.string.strength_label);
        TextView value = findViewById(R.id.find_value);
        value.setText(signal < 0 ? getResources().getString(R.string.signal_missing)
                : getResources().getString(R.string.signal_reading, signal));
        value.setTextColor(signal < 0 ? getContext().getColor(R.color.quiet) : scale.color(signal, simulation));
        value.setContentDescription(describe(getContext(), signal));
        ((SignalBars) findViewById(R.id.find_segments)).display(signal, simulation);
        if (finder.running()) finder.hear(signal);
    }

    static String describe(Context context, int signal) {
        return signal < 0 ? context.getString(R.string.no_strength)
                : context.getString(R.string.signal_strength, signal);
    }

    void silence() {
        removeCallbacks(checkAudio);
        tone.setChecked(false);
        hint.setText(R.string.finder_hint);
        finder.stop();
    }

    @Override protected void onDetachedFromWindow() {
        silence();
        super.onDetachedFromWindow();
    }
}

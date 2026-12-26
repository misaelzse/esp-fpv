package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.Typeface;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.RelativeSizeSpan;
import android.util.AttributeSet;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.GridLayout;
import android.widget.LinearLayout;
import java.util.function.Consumer;
import org.espdroid.app.R;
import org.espdroid.app.receiver.Channel;
import org.espdroid.app.receiver.ReceiverState;

/** Preview bands locally. Only choosing a frequency asks the receiver to tune. */
public final class ChannelPicker extends LinearLayout {
    private LinearLayout bands;
    private GridLayout grid;
    private String current;
    private char band;
    private Consumer<Channel> choose;

    public ChannelPicker(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    void setup(Consumer<Channel> listener) {
        choose = listener;
        bands = findViewById(R.id.bands);
        grid = findViewById(R.id.channel_grid);
        for (char id : Channel.BANDS.toCharArray()) {
            Button key = key(R.drawable.band_key);
            key.setContentDescription(getResources().getString(R.string.select_band, String.valueOf(id)));
            key.setText(String.valueOf(id));
            key.setOnClickListener(v -> browse(id));
            bands.addView(key, new LinearLayout.LayoutParams(dp(48), LayoutParams.WRAP_CONTENT, 1f));
        }
        for (int i = 0; i < Channel.PER_BAND; i++) {
            Button key = key(R.drawable.channel_key);
            key.setMinHeight(dp(66));
            key.setOnClickListener(v -> choose.accept((Channel) v.getTag()));
            GridLayout.LayoutParams cell = new GridLayout.LayoutParams();
            cell.columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f);
            cell.width = 0;
            cell.height = LayoutParams.WRAP_CONTENT;
            cell.setMargins(dp(3), dp(3), dp(3), dp(3));
            grid.addView(key, cell);
        }
    }

    private int dp(int n) {
        return Math.round(n * getResources().getDisplayMetrics().density);
    }

    private Button key(int background) {
        Button key = new Button(getContext(), null, android.R.attr.borderlessButtonStyle);
        key.setBackgroundResource(background);
        key.setMinimumWidth(dp(48));
        key.setMinWidth(dp(48));
        key.setMinHeight(dp(48));
        key.setPadding(0, dp(4), 0, dp(4));
        key.setTextSize(16);
        key.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        key.setAllCaps(false);
        key.setGravity(Gravity.CENTER);
        return key;
    }

    void open(ReceiverState state) {
        Channel channel = Channel.named(state.channel());
        current = state.channel();
        browse(channel == null ? Channel.BANDS.charAt(0) : channel.band());
        findViewById(R.id.last_scan).setVisibility(state.found().isEmpty() ? GONE : VISIBLE);
    }

    void display(ReceiverState state) {
        if (!current.equals(state.channel())) {
            current = state.channel();
            browse(band);
        }
    }

    private void browse(char next) {
        band = next;
        for (int i = 0; i < bands.getChildCount(); i++) {
            Button key = (Button) bands.getChildAt(i);
            boolean selected = Channel.BANDS.charAt(i) == next;
            key.setSelected(selected);
            key.setTextColor(selected ? ColorScheme.color(getContext(), R.attr.controlColor)
                    : getContext().getColor(R.color.text));
        }
        for (Channel channel : Channel.ALL) {
            if (channel.band() != next) continue;
            Button key = (Button) grid.getChildAt(channel.number() - 1);
            SpannableString label = new SpannableString(
                    getResources().getString(R.string.channel_choice, channel.name(), channel.mhz()));
            label.setSpan(new RelativeSizeSpan(.82f), channel.name().length() + 1, label.length(),
                    Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            key.setText(label);
            key.setContentDescription(getResources().getString(R.string.channel, channel.name(), channel.mhz()));
            key.setTag(channel);
            boolean selected = current.equals(channel.name());
            key.setSelected(selected);
            key.setTextColor(selected ? ColorScheme.color(getContext(), R.attr.onControlColor)
                    : getContext().getColor(R.color.text));
        }
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec);
        if (grid != null) {
            int columns = getResources().getConfiguration().fontScale > 1.4f || width < dp(284) ? 2 : 4;
            if (grid.getColumnCount() != columns) grid.setColumnCount(columns);
        }
        super.onMeasure(widthSpec, heightSpec);
    }
}

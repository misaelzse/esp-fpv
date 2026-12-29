package org.espdroid.app.ui;

import android.content.Context;
import android.os.Build;
import android.util.AttributeSet;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.function.Consumer;
import org.espdroid.app.R;
import org.espdroid.app.capture.Frame;
import org.espdroid.app.receiver.Channel;
import org.espdroid.app.receiver.FoundDrone;
import org.espdroid.app.receiver.ReceiverState;
import org.espdroid.app.stream.Picture;

/** A single scrollable panel, docked on the right or at the bottom in portrait. */
public final class ViewerSheet extends FrameLayout {
    enum Page {
        CHANNELS(R.id.channel_page, R.string.channels, R.id.channel),
        RESULTS(R.id.results_page, R.string.results, R.id.scan),
        FIND(R.id.find_page, R.string.finder_title, R.id.find),
        IMAGE(R.id.image_page, R.string.image_title, R.id.image),
        SHARE(R.id.share_page, R.string.share_title, R.id.share);

        final int body, title, trigger;

        Page(int body, int title, int trigger) {
            this.body = body;
            this.title = title;
            this.trigger = trigger;
        }
    }

    private ChannelPicker channels;
    private FinderPanel finder;
    private ImageOptions image;
    private SharePanel share;
    private ScrollView sheet;
    private ViewerOverlay screen;
    private Consumer<Channel> choose;
    private ReceiverState state;
    private boolean simulation;
    private Page page;

    public ViewerSheet(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    void setup(Consumer<Channel> listener, Runnable dismiss) {
        choose = listener;
        sheet = findViewById(R.id.sheet);
        channels = findViewById(R.id.channel_page);
        channels.setup(listener);
        finder = findViewById(R.id.find_page);
        image = findViewById(R.id.image_page);
        share = findViewById(R.id.share_page);
        findViewById(R.id.close_picker).setOnClickListener(v -> dismiss.run());
        findViewById(R.id.last_scan).setOnClickListener(v -> open(Page.RESULTS, state, simulation));
        findViewById(R.id.manual).setOnClickListener(v -> open(Page.CHANNELS, state, simulation));
        setOnClickListener(v -> dismiss.run());
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    void begin(ViewerOverlay viewer, Picture picture, Consumer<String> resize) {
        screen = viewer;
        image.begin(viewer, picture, resize);
        share.begin(viewer, picture);
    }

    void end() {
        finder.silence();
        image.end();
        share.end();
        screen = null;
        state = null;
    }

    void open(Page next, ReceiverState current, boolean demo) {
        page = next;
        screen.panel(true);
        simulation = demo;
        state = null;
        for (Page item : Page.values()) {
            findViewById(item.body).setVisibility(item == page ? VISIBLE : GONE);
        }
        ((TextView) findViewById(R.id.panel_title)).setText(page.title);
        if (Build.VERSION.SDK_INT >= 28) setAccessibilityPaneTitle(getResources().getString(page.title));
        findViewById(R.id.shade).setVisibility(page == Page.IMAGE ? GONE : VISIBLE);
        if (page == Page.CHANNELS) channels.open(current);
        display(current);
        setVisibility(VISIBLE);
        sheet.scrollTo(0, 0);
        findViewById(R.id.close_picker).requestFocus();
    }

    void display(ReceiverState current) {
        boolean changed = state == null || !current.channel().equals(state.channel()) || current.mhz() != state.mhz();
        if (changed) {
            ((TextView) findViewById(R.id.current_channel)).setText(getResources().getString(
                    simulation ? R.string.simulation_channel : R.string.current_channel,
                    StatusText.channel(getResources(), current)));
        }
        if (page == Page.CHANNELS) channels.display(current);
        if (page == Page.IMAGE) image.display(current);
        if (page == Page.FIND && (state == null || current.signal() != state.signal())) {
            finder.display(current.signal(), simulation);
        }
        if (page == Page.RESULTS && (state == null || changed || !current.found().equals(state.found()))) results(current);
        state = current;
    }

    void permissionAnswered(int request) {
        share.permissionAnswered(request);
    }

    boolean previewing() {
        return page == Page.IMAGE;
    }

    void close() {
        if (page == Page.FIND) finder.silence();
        if (page == Page.IMAGE) screen.preview(0, 0);
        setVisibility(GONE);
        screen.panel(false);
        screen.findViewById(page.trigger).requestFocus();
        page = null;
        state = null;
    }

    private void results(ReceiverState current) {
        ((TextView) findViewById(R.id.results_help)).setText(
                current.found().isEmpty() ? R.string.results_empty : R.string.results_note);
        LinearLayout rows = findViewById(R.id.candidates);
        rows.removeAllViews();
        for (FoundDrone signal : current.found()) {
            View row = LayoutInflater.from(getContext()).inflate(R.layout.result_row, rows, false);
            Channel channel = signal.channel();
            String label = getResources().getString(R.string.channel, channel.name(), channel.mhz());
            ((TextView) row.findViewById(R.id.result_channel)).setText(label);
            ((SignalBars) row.findViewById(R.id.result_bars)).display(signal.quality(), simulation);
            ((TextView) row.findViewById(R.id.result_quality)).setText(
                    getResources().getString(R.string.signal_known, signal.quality()));
            row.setSelected(current.channel().equals(channel.name()));
            row.setContentDescription(getResources().getString(R.string.result_label, label, signal.quality()));
            row.setOnClickListener(v -> choose.accept(channel));
            rows.addView(row);
        }
    }

    private int dp(int n) {
        return Math.round(n * getResources().getDisplayMetrics().density);
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec);
        int height = MeasureSpec.getSize(heightSpec);
        boolean wide = width > height;
        boolean warningBelow = width - height * Frame.SHAPE <= dp(252) || height <= dp(325);
        LayoutParams params = (LayoutParams) sheet.getLayoutParams();
        int margin = width < dp(355) ? dp(4) : dp(8);
        params.setMargins(margin, margin, margin, warningBelow ? dp(48) : margin);
        params.width = Math.min(width - 2 * margin, dp(wide && previewing() ? 330 : 400));
        params.gravity = wide ? Gravity.END | Gravity.CENTER_VERTICAL : Gravity.CENTER_HORIZONTAL | Gravity.BOTTOM;
        if (!wide && previewing()) params.topMargin = Math.min(dp(235), height / 3);
        super.onMeasure(widthSpec, heightSpec);
    }

    @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
        super.onLayout(changed, left, top, right, bottom);
        if (previewing()) {
            boolean wide = getWidth() > getHeight();
            screen.preview(wide ? sheet.getLeft() : getWidth(), wide ? getHeight() : sheet.getTop());
        }
    }
}

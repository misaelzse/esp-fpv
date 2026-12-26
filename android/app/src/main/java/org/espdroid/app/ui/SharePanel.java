package org.espdroid.app.ui;

import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.AttributeSet;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.espdroid.app.R;
import org.espdroid.app.share.PictureShare;
import org.espdroid.app.share.QrCode;
import org.espdroid.app.stream.Picture;

/** Starts and stops sharing. It goes on with the panel closed, and a badge over the video says so. */
public final class SharePanel extends LinearLayout implements PictureShare.Listener {
    private static final int PERMISSION_REQUEST = 1;
    private static final int COUNT_MS = 1000;

    private PictureShare share;
    private View shareButton;
    private TextView badge;
    private TextView help;
    private Button toggle;
    private final Runnable count = this::count;

    public SharePanel(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    @Override protected void onFinishInflate() {
        super.onFinishInflate();
        help = findViewById(R.id.share_help);
        toggle = findViewById(R.id.share_toggle);
        toggle.setOnClickListener(v -> {
            if (share.running()) stop();
            else if (allowed()) start();
            else ((Activity) getContext()).requestPermissions(
                        new String[] {PictureShare.PERMISSION}, PERMISSION_REQUEST);
        });
    }

    void begin(View screen, Picture picture) {
        shareButton = screen.findViewById(R.id.share);
        badge = screen.findViewById(R.id.share_badge);
        share = new PictureShare(getContext(), picture, this);
        idle(R.string.share_help);
    }

    void end() {
        if (share == null) return;
        stop();
        share = null;
    }

    private boolean allowed() {
        return Build.VERSION.SDK_INT < PictureShare.PERMISSION_SINCE
                || getContext().checkSelfPermission(PictureShare.PERMISSION) == PackageManager.PERMISSION_GRANTED;
    }

    /** The session may have ended while the system was asking. */
    void permissionAnswered(int request) {
        if (request != PERMISSION_REQUEST || share == null) return;
        if (allowed()) start();
        else idle(R.string.share_not_allowed);
    }

    private void start() {
        toggle.setEnabled(false);
        share.start();
    }

    private void stop() {
        share.stop();
        idle(R.string.share_help);
    }

    private void idle(int text) {
        removeCallbacks(count);
        help.setText(text);
        help.setVisibility(VISIBLE);
        findViewById(R.id.share_address_row).setVisibility(GONE);
        toggle.setEnabled(true);
        toggle.setText(R.string.share_start);
        shareButton.setSelected(false);
        badge.setVisibility(GONE);
    }

    @Override public void sharing(String address) {
        help.setVisibility(GONE);
        ((QrView) findViewById(R.id.share_code)).show(new QrCode(address));
        ((TextView) findViewById(R.id.share_address)).setText(address);
        findViewById(R.id.share_address_row).setVisibility(VISIBLE);
        toggle.setEnabled(true);
        toggle.setText(R.string.share_stop);
        shareButton.setSelected(true);
        badge.setVisibility(VISIBLE);
        count();
    }

    @Override public void failed(PictureShare.Problem problem) {
        idle(problem == PictureShare.Problem.NO_WIFI ? R.string.share_no_wifi : R.string.share_failed);
    }

    private void count() {
        removeCallbacks(count);
        int watching = share.watching();
        String text = getResources().getQuantityString(R.plurals.share_watching, watching, watching);
        ((TextView) findViewById(R.id.share_count)).setText(text);
        badge.setText(getResources().getString(R.string.share_badge, watching));
        badge.setContentDescription(getResources().getString(R.string.share_badge_label, text));
        postDelayed(count, COUNT_MS);
    }
}

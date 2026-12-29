package org.espdroid.app.ui;

import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;
import java.util.function.IntConsumer;
import org.espdroid.app.R;
import org.espdroid.app.capture.PictureCapture;
import org.espdroid.app.stream.Picture;

/** Binds one session's picture to the capture buttons. The recorder owns the file until it reports back. */
final class CaptureControls {
    private final Button photo;
    private final Button record;
    private final TextView clock;
    private final View quickFit;
    private final IntConsumer notify;
    private final PictureCapture stills;
    private final PictureCapture video;
    private final Runnable updateTime = this::updateTime;
    private long start;
    private boolean savingPhoto;
    private boolean savingVideo;
    private boolean seeingVideo;
    private boolean closed;

    CaptureControls(View screen, Picture picture, IntConsumer notify) {
        this.notify = notify;
        photo = screen.findViewById(R.id.photo);
        record = screen.findViewById(R.id.record);
        clock = screen.findViewById(R.id.record_clock);
        quickFit = screen.findViewById(R.id.quick_fit);
        // A failed write can be either file. Give each operation a separate completion callback.
        stills = new PictureCapture(screen.getContext(), picture, result -> {
            savingPhoto = false;
            complete(result);
        });
        video = new PictureCapture(screen.getContext(), picture, result -> {
            savingVideo = false;
            complete(result);
        });
        photo.setOnClickListener(v -> {
            if (!seeingVideo || savingPhoto || closed) return;
            savingPhoto = true;
            paint();
            stills.takePhoto();
        });
        record.setOnClickListener(v -> {
            if (closed || savingVideo) return;
            if (video.recording()) {
                stopVideo();
            } else if (seeingVideo) {
                start = SystemClock.elapsedRealtime();
                video.startRecording();
            }
            paint();
        });
        paint();
    }

    void show(boolean live) {
        if (live == seeingVideo) return;
        seeingVideo = live;
        // Temporary signal loss or a scan must leave the user able to stop the recording.
        paint();
    }

    private void stopVideo() {
        savingVideo = true;
        video.stopRecording();
        clock.removeCallbacks(updateTime);
    }

    private void paint() {
        boolean recording = video.recording();
        enable(photo, seeingVideo && !savingPhoto);
        enable(record, !savingVideo && (seeingVideo || recording));
        record.setText(recording ? R.string.stop : R.string.record);
        record.setContentDescription(record.getResources().getString(recording ? R.string.stop_label : R.string.record_label));
        record.setCompoundDrawablesRelativeWithIntrinsicBounds(0, recording ? R.drawable.ic_stop : R.drawable.ic_record, 0, 0);
        clock.setVisibility(recording ? View.VISIBLE : View.GONE);
        // The timer owns this corner while recording. The Image panel remains available.
        quickFit.setVisibility(seeingVideo && !recording ? View.VISIBLE : View.GONE);
        clock.removeCallbacks(updateTime);
        if (recording) updateTime();
    }

    static void enable(View view, boolean enabled) {
        view.setEnabled(enabled);
        view.setAlpha(enabled ? 1f : .4f);
    }

    private void updateTime() {
        if (closed || !video.recording()) return;
        long elapsed = SystemClock.elapsedRealtime() - start;
        String text = clock.getResources().getString(R.string.recording_time, elapsed / 60000, elapsed / 1000 % 60);
        clock.setText(text);
        clock.setContentDescription(clock.getResources().getString(R.string.recording_label, text));
        clock.postDelayed(updateTime, 1000 - elapsed % 1000);
    }

    private void complete(PictureCapture.Result result) {
        if (closed) return;
        paint();
        boolean gallery = Build.VERSION.SDK_INT >= 29;
        notify.accept(switch (result) {
            case PHOTO_SAVED -> gallery ? R.string.capture_photo_gallery : R.string.capture_photo_app;
            case VIDEO_SAVED -> gallery ? R.string.capture_video_gallery : R.string.capture_video_app;
            case NO_PICTURE -> R.string.capture_no_picture;
            case FAILED -> R.string.capture_failed;
        });
    }

    void close() {
        closed = true;
        clock.removeCallbacks(updateTime);
        clock.setVisibility(View.GONE);
        video.stopRecording();
        photo.setOnClickListener(null);
        record.setOnClickListener(null);
    }
}

package org.espdroid.app.capture;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.RectF;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.io.FileOutputStream;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.espdroid.app.stream.Picture;

/** Saves photos and videos of a picture. Its methods and its listener belong to the main thread. */
public final class PictureCapture {
    public enum Result { PHOTO_SAVED, VIDEO_SAVED, NO_PICTURE, FAILED }

    public interface Listener {
        void captured(Result result);
    }

    private static final DateTimeFormatter NAME = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss-SSS", Locale.ROOT);
    private static final long LOOK_MS = 15;

    private final Context context;
    private final Picture picture;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private Recording recording;

    public PictureCapture(Context context, Picture picture, Listener listener) {
        this.context = context.getApplicationContext();
        this.picture = picture;
        this.listener = listener;
    }

    public void takePhoto() {
        new Thread(() -> report(photo()), "photo").start();
    }

    public boolean recording() {
        return recording != null;
    }

    public void startRecording() {
        if (recording != null) return;
        recording = new Recording();
        recording.start();
    }

    /** The listener hears about the file when it is complete. */
    public void stopRecording() {
        if (recording == null) return;
        recording.stopped = true;
        recording = null;
    }

    private Result photo() {
        Frame frame = new Frame(picture);
        frame.update();
        if (frame.empty()) return Result.NO_PICTURE;
        Bitmap photo = Bitmap.createBitmap(VideoWriter.WIDTH, VideoWriter.HEIGHT, Bitmap.Config.ARGB_8888);
        frame.draw(new Canvas(photo), new RectF(0, 0, VideoWriter.WIDTH, VideoWriter.HEIGHT));
        try (GalleryFile file = GalleryFile.create(context, GalleryFile.Kind.PHOTO, name())) {
            if (!photo.compress(Bitmap.CompressFormat.PNG, 100, new FileOutputStream(file.descriptor()))) {
                return Result.FAILED;
            }
            file.keep();
            return Result.PHOTO_SAVED;
        } catch (IOException | RuntimeException e) {
            return Result.FAILED;
        }
    }

    private static String name() {
        return LocalDateTime.now().format(NAME);
    }

    private void report(Result result) {
        main.post(() -> listener.captured(result));
    }

    private final class Recording extends Thread {
        volatile boolean stopped;

        Recording() {
            super("recording");
        }

        @Override public void run() {
            Result result = record();
            main.post(() -> {
                if (recording == this) recording = null; /* it failed before anyone stopped it */
                listener.captured(result);
            });
        }

        private Result record() {
            Frame frame = new Frame(picture);
            boolean any = false;
            try (GalleryFile file = GalleryFile.create(context, GalleryFile.Kind.VIDEO, name());
                    VideoWriter writer = new VideoWriter(file.descriptor())) {
                while (!stopped) {
                    if (frame.update() && !frame.empty()) {
                        writer.write(frame);
                        any = true;
                    }
                    SystemClock.sleep(LOOK_MS);
                }
                if (!any) return Result.NO_PICTURE;
                writer.finish();
                file.keep();
                return Result.VIDEO_SAVED;
            } catch (IOException | RuntimeException e) {
                return Result.FAILED;
            }
        }
    }
}

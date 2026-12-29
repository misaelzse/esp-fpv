package org.espdroid.app.share;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Map;
import org.espdroid.app.R;
import org.espdroid.app.stream.Picture;

/** Lets other phones of the same Wi-Fi watch the picture in their browser. It belongs to the main thread. */
public final class PictureShare {
    public interface Listener {
        /** The address to open, short enough for a QrCode. */
        void sharing(String address);
        void failed(Problem problem);
    }

    public enum Problem { NO_WIFI, FAILED }

    /** Required from Android 17. Ask for it before start(). */
    public static final String PERMISSION = "android.permission.ACCESS_LOCAL_NETWORK";
    public static final int PERMISSION_SINCE = 37;

    private static final String LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"; /* none that look alike */
    private static final int CODE_LENGTH = 6;

    private final Context context;
    private final Picture picture;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private Attempt attempt;

    public PictureShare(Context context, Picture picture, Listener listener) {
        this.context = context;
        this.picture = picture;
        this.listener = listener;
    }

    public void start() {
        if (attempt != null) return;
        attempt = new Attempt();
        new Thread(attempt, "share").start();
    }

    /** Disconnects everyone. The address stops working for good, since each start uses a new code. */
    public void stop() {
        if (attempt == null) return;
        Attempt old = attempt;
        attempt = null;
        old.end();
    }

    public boolean running() {
        return attempt != null;
    }

    /** How many devices are watching now. */
    public int watching() {
        return attempt == null ? 0 : attempt.watching();
    }

    private static String code() {
        SecureRandom random = new SecureRandom();
        StringBuilder code = new StringBuilder();
        for (int i = 0; i < CODE_LENGTH; i++) code.append(LETTERS.charAt(random.nextInt(LETTERS.length())));
        return code.toString();
    }

    private Map<String, VideoServer.File> page() throws IOException {
        String html = new String(asset("page.html"), StandardCharsets.UTF_8)
                .replace("{{language}}", context.getString(R.string.language))
                .replace("{{waiting}}", context.getString(R.string.shared_waiting))
                .replace("{{lost}}", context.getString(R.string.shared_lost))
                .replace("{{fill}}", context.getString(R.string.fill_short))
                .replace("{{fit}}", context.getString(R.string.fit_short))
                .replace("{{warning}}", context.getString(R.string.no_flight));
        return Map.of("", new VideoServer.File("text/html; charset=utf-8", html.getBytes(StandardCharsets.UTF_8)),
                "page.css", new VideoServer.File("text/css; charset=utf-8", asset("page.css")),
                "page.js", new VideoServer.File("text/javascript; charset=utf-8", asset("page.js")));
    }

    private byte[] asset(String name) throws IOException {
        try (InputStream in = context.getAssets().open("share/" + name)) {
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] part = new byte[4096];
            for (int count; (count = in.read(part)) > 0;) all.write(part, 0, count);
            return all.toByteArray();
        }
    }

    /** One start. It opens the server outside the main thread and may be stopped before it finishes. */
    private final class Attempt implements Runnable {
        private VideoServer server;
        private boolean ended;

        @Override public void run() {
            try {
                String host = LocalAddress.find();
                if (host == null) {
                    fail(Problem.NO_WIFI);
                    return;
                }
                String code = code();
                VideoServer opened = new VideoServer(code, page(), new FrameShots(picture));
                if (!keep(opened)) {
                    opened.close();
                    return;
                }
                String address = "http://" + host + ":" + opened.port() + "/" + code + "/";
                main.post(() -> {
                    if (attempt == this) listener.sharing(address);
                });
            } catch (IOException | RuntimeException e) {
                fail(Problem.FAILED);
            }
        }

        private synchronized boolean keep(VideoServer opened) {
            if (!ended) server = opened;
            return !ended;
        }

        private void fail(Problem problem) {
            main.post(() -> {
                if (attempt != this) return;
                attempt = null;
                listener.failed(problem);
            });
        }

        synchronized int watching() {
            return server == null ? 0 : server.watching();
        }

        synchronized void end() {
            ended = true;
            if (server == null) return;
            VideoServer old = server;
            new Thread(() -> {
                try {
                    old.close();
                } catch (IOException e) {
                    /* It was already closed. */
                }
            }, "share end").start();
        }
    }
}

package org.espdroid.app.ui;

import android.app.Activity;
import android.content.Intent;
import android.hardware.usb.UsbManager;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.TextView;
import java.io.IOException;
import org.espdroid.app.R;
import org.espdroid.app.demo.DemoReceiver;
import org.espdroid.app.receiver.Link;
import org.espdroid.app.receiver.ReceiverKey;
import org.espdroid.app.receiver.ReceiverSession;
import org.espdroid.app.receiver.ReceiverState;
import org.espdroid.app.stream.Picture;
import org.espdroid.app.usb.BoardFinder;

/** The only screen: the picture, the state of the receiver and the keys to tune it. */
public final class ViewerActivity extends Activity implements BoardFinder.Listener {
    private final Picture picture = new Picture();
    private BoardFinder finder;
    private ReceiverSession session;
    private PictureView view;
    private TextView status;
    private View welcome;
    private View controls;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        setContentView(R.layout.viewer);
        status = findViewById(R.id.status);
        welcome = findViewById(R.id.welcome);
        controls = findViewById(R.id.controls);
        view = findViewById(R.id.picture);
        view.setOnClickListener(v -> toggleControls());
        finder = new BoardFinder(this, this);
        findViewById(R.id.connect).setOnClickListener(v -> finder.find(true));
        findViewById(R.id.demo).setOnClickListener(v -> begin(demo()));
        findViewById(R.id.disconnect).setOnClickListener(v -> end(getString(R.string.disconnected)));
        key(R.id.band, ReceiverKey.NEXT_BAND);
        key(R.id.channel, ReceiverKey.NEXT_CHANNEL);
        key(R.id.scan, ReceiverKey.SCAN);
        end(getString(R.string.welcome));
    }

    private void key(int button, ReceiverKey key) {
        findViewById(button).setOnClickListener(v -> {
            if (session != null) session.press(key);
        });
    }

    private static Link demo() {
        return new DemoReceiver(SystemClock::elapsedRealtime, SystemClock::sleep);
    }

    @Override protected void onStart() {
        super.onStart();
        finder.start();
        if (UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(getIntent().getAction())) finder.find(false);
    }

    /** Android calls this when the board is plugged in, and has then given permission to use it. */
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (session == null && UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(intent.getAction())) finder.find(false);
    }

    @Override protected void onStop() {
        finder.stop();
        if (session != null) end(getString(R.string.disconnected));
        super.onStop();
    }

    @Override public void opened(Link link) {
        begin(link);
    }

    @Override public void failed(BoardFinder.Problem problem) {
        status.setText(StatusText.of(getResources(), problem));
    }

    private void begin(Link link) {
        if (session != null) session.stop();
        picture.clear();
        view.show(picture);
        SessionListener listener = new SessionListener();
        listener.owner = session = new ReceiverSession(link, picture, listener, SystemClock::elapsedRealtime);
        new Thread(session, "receiver").start();
        welcome.setVisibility(View.GONE);
        controls.setVisibility(View.VISIBLE);
        status.setText(R.string.identifying);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void end(String reason) {
        if (session != null) session.stop();
        session = null;
        view.show(null);
        welcome.setVisibility(View.VISIBLE);
        controls.setVisibility(View.GONE);
        status.setVisibility(View.VISIBLE);
        status.setText(reason);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        bars(true);
    }

    private void toggleControls() {
        if (session == null) return;
        boolean show = controls.getVisibility() != View.VISIBLE;
        controls.setVisibility(show ? View.VISIBLE : View.GONE);
        status.setVisibility(show ? View.VISIBLE : View.GONE);
        bars(show);
    }

    @SuppressWarnings("deprecation")
    private void bars(boolean show) {
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController insets = getWindow().getInsetsController();
            if (insets == null) return;
            insets.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (show) insets.show(WindowInsets.Type.systemBars());
            else insets.hide(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(show ? 0 : View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    /** Brings the calls of a session to the main thread, and drops them once another session has replaced it. */
    private final class SessionListener implements ReceiverSession.Listener {
        ReceiverSession owner;

        @Override public void changed(ReceiverState state) {
            runOnUiThread(() -> {
                if (session == owner) status.setText(StatusText.of(getResources(), state));
            });
        }

        @Override public void ended(IOException error) {
            runOnUiThread(() -> {
                if (session == owner && error != null) end(getString(R.string.connection_lost));
            });
        }
    }
}

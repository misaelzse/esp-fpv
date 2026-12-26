package org.espdroid.app.ui;

import static org.junit.Assert.assertTrue;

import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.view.View;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.time.Duration;
import java.util.function.BooleanSupplier;
import org.espdroid.app.R;
import org.robolectric.shadows.ShadowDialog;
import org.robolectric.shadows.ShadowLooper;

/** Drives the activity itself and takes pictures of it. */
abstract class ScreenTest {
    protected ViewerActivity activity;

    protected View view(int id) {
        return activity.findViewById(id);
    }

    protected String text(int id) {
        return ((TextView) view(id)).getText().toString();
    }

    protected void waitFor(String name, BooleanSupplier condition) throws InterruptedException {
        ShadowLooper main = ShadowLooper.shadowMainLooper();
        long deadline = System.nanoTime() + 45_000_000_000L;
        while (!condition.getAsBoolean()) {
            assertTrue("waiting for " + name + ", got " + describe(), System.nanoTime() < deadline);
            if (main.isIdle()) waitForThreads();
            else main.runOneTask();
        }
    }

    /** Lets the short animations of the screen finish. */
    protected void settle() throws InterruptedException {
        ShadowLooper.shadowMainLooper().idleFor(Duration.ofMillis(180));
    }

    protected void save(String name) throws IOException, InterruptedException {
        settle();
        View screen = activity.getWindow().getDecorView();
        Bitmap bitmap = Bitmap.createBitmap(screen.getWidth(), screen.getHeight(), Bitmap.Config.ARGB_8888);
        screen.draw(new Canvas(bitmap));
        File folder = new File(System.getProperty("pictures"));
        assertTrue(folder.isDirectory() || folder.mkdirs());
        try (FileOutputStream file = new FileOutputStream(new File(folder, name + ".png"))) {
            assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, file));
        }
        bitmap.recycle();
    }

    protected void targets(int... ids) {
        float density = activity.getResources().getDisplayMetrics().density;
        for (int id : ids) {
            View item = view(id);
            assertTrue("not shown: " + item, item.isShown());
            assertTrue("too small: " + item, Math.min(item.getWidth(), item.getHeight()) >= 48 * density);
        }
    }

    /** What the screen says, for the message of a failure. */
    protected String describe() {
        return text(R.id.status) + " / " + text(R.id.frequency) + " / " + text(R.id.frame_rate);
    }

    /** What the test does while the main thread has nothing to do. */
    protected void waitForThreads() throws InterruptedException {
        Thread.sleep(3);
    }

    /** Starts one of the simulations: the video, the control, or both. */
    protected void demo(int choice) {
        view(R.id.demo).performClick();
        ((AlertDialog) ShadowDialog.getLatestDialog()).getListView().performItemClick(null, choice, choice);
    }
}

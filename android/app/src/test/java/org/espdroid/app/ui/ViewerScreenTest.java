package org.espdroid.app.ui;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.view.View;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import org.espdroid.app.R;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowLooper;

/** Opens the real screen with the demo receiver and leaves pictures of it in build/pictures. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 35)
public final class ViewerScreenTest {
    private static final long WAIT_NS = 60_000_000_000L;

    private ViewerActivity activity;

    private String status() {
        return ((TextView) activity.findViewById(R.id.status)).getText().toString();
    }

    private void waitForStatus(String part) throws InterruptedException {
        ShadowLooper main = ShadowLooper.shadowMainLooper();
        long end = System.nanoTime() + WAIT_NS;
        while (!status().contains(part)) {
            assertTrue("waited for \"" + part + "\" but it says \"" + status() + "\"", System.nanoTime() < end);
            if (main.isIdle()) Thread.sleep(5);
            else main.runOneTask();
        }
    }

    private void save(String name) throws IOException {
        View screen = activity.getWindow().getDecorView();
        Bitmap bitmap = Bitmap.createBitmap(screen.getWidth(), screen.getHeight(), Bitmap.Config.ARGB_8888);
        screen.draw(new Canvas(bitmap));
        File folder = new File(System.getProperty("pictures"));
        assertTrue(folder.isDirectory() || folder.mkdirs());
        try (FileOutputStream file = new FileOutputStream(new File(folder, name + ".png"))) {
            assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, file));
        }
    }

    private void visit(String name, String rate) throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            save(name + "-welcome");
            activity.findViewById(R.id.connect).performClick();
            assertEquals(activity.getString(R.string.no_board), status());
            activity.findViewById(R.id.demo).performClick();
            waitForStatus("R1 · 5658 MHz · 7");
            assertTrue(status().endsWith(rate));
            save(name + "-video");
            activity.findViewById(R.id.channel).performClick();
            waitForStatus("R2 · 5695 MHz");
            activity.findViewById(R.id.picture).performClick();
            assertEquals(View.GONE, activity.findViewById(R.id.controls).getVisibility());
            activity.findViewById(R.id.picture).performClick();
            activity.findViewById(R.id.disconnect).performClick();
            assertEquals(activity.getString(R.string.disconnected), status());
        }
    }

    @Test @Config(qualifiers = "en-w412dp-h892dp-port-xhdpi") public void portraitInEnglish() throws Exception {
        visit("portrait", "pictures per second");
    }

    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi") public void landscapeInSpanish() throws Exception {
        visit("landscape", "imágenes por segundo");
    }
}

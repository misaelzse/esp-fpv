package org.espdroid.app.ui;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.os.Environment;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.locks.LockSupport;
import org.espdroid.app.R;
import org.espdroid.app.boards.Boards;
import org.espdroid.app.capture.PictureCapture;
import org.espdroid.app.finder.DroneFinder;
import org.espdroid.app.share.PictureShare;
import org.espdroid.app.stream.Picture;
import org.espdroid.app.receiver.Channel;
import org.espdroid.app.receiver.Link;
import org.espdroid.app.stream.RowPacket;
import org.espdroid.app.stream.VideoRow;
import org.espdroid.app.usb.BoardFinder;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadows.ShadowDialog;
import org.robolectric.shadows.ShadowLooper;
import org.robolectric.shadows.ShadowSystemClock;

/** Renders the activity itself. All inputs are the demo or local in-memory receiver links. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 35)
public final class ViewerScreenTest extends ScreenTest {
    private void checkViewer() {
        android.graphics.Rect frame = new android.graphics.Rect();
        assertTrue(view(R.id.screen).getGlobalVisibleRect(frame));
        java.util.List<android.graphics.Rect> areas = new java.util.ArrayList<>();
        for (int id : new int[] {R.id.disconnect, R.id.source, R.id.frequency, R.id.levels, R.id.channel,
                R.id.scan, R.id.find, R.id.photo, R.id.record, R.id.image, R.id.caution, R.id.quick_fit}) {
            android.graphics.Rect area = new android.graphics.Rect();
            View key = view(id);
            assertTrue("visible " + key, key.isShown() && key.getGlobalVisibleRect(area));
            assertTrue("within viewport " + key, frame.contains(area));
            assertFalse("center clear " + key, area.contains(frame.centerX(), frame.centerY()));
            for (android.graphics.Rect other : areas) {
                assertFalse("overlap " + area + " " + other + " " + key, android.graphics.Rect.intersects(area, other));
            }
            areas.add(area);
        }
    }

    @Test @Config(qualifiers = "es-w320dp-h568dp-port-xhdpi")
    public void smallPhoneOverlay() throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            save("small-es-welcome");
            targets(R.id.connect, R.id.demo, R.id.colors);
            demo(0);
            waitFor("video", () -> text(R.id.frequency).contains("R1") && view(R.id.picture).isShown());
            if (!view(R.id.controls).isShown()) view(R.id.picture).performClick();
            save("small-es-video");
            checkViewer();
            activity.onUserInteraction();
            view(R.id.quick_fit).performClick();
            save("small-es-filled");
            checkViewer();
        }
    }

    private void visit(String name) throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            save(name + "-welcome");
            targets(R.id.connect, R.id.demo);
            view(R.id.connect).performClick();
            assertEquals(activity.getString(R.string.no_board), text(R.id.problem));
            activity.failed(BoardFinder.Problem.NO_PERMISSION);
            assertEquals(activity.getString(R.string.no_permission), text(R.id.problem));
            save(name + "-error");

            demo(0);
            // Let the receiver finish the startup window before checking the steady demo rate.
            waitFor("demo video", () -> text(R.id.frequency).contains("R1")
                    && text(R.id.frame_rate).startsWith("7") && view(R.id.picture).isShown());
            if (!view(R.id.controls).isShown()) view(R.id.picture).performClick();
            assertTrue(view(R.id.frame_rate).getContentDescription().toString().endsWith("second")
                    || view(R.id.frame_rate).getContentDescription().toString().endsWith("segundo"));
            save(name + "-video");
            targets(R.id.disconnect, R.id.photo, R.id.record, R.id.scan, R.id.channel, R.id.find, R.id.image,
                    R.id.share, R.id.quick_fit);
            checkViewer();
            // The demo advances the simulated clock while PNGs are encoded.
            // performClick alone skips the activity's real touch notification.
            activity.onUserInteraction();
            view(R.id.quick_fit).performClick();
            assertTrue(((android.widget.Switch) view(R.id.fill)).isChecked());
            assertEquals(activity.getString(R.string.fit_short), text(R.id.quick_fit));
            save(name + "-filled");
            checkViewer();
            assertTrue(view(R.id.picture).getScaleX() > 1f);
            view(R.id.picture).performClick();
            assertFalse(view(R.id.quick_fit).isShown());
            assertTrue(view(R.id.caution).isShown());
            assertTrue(view(R.id.quiet_source).isShown());
            assertEquals(activity.getString(R.string.simulation), text(R.id.quiet_source));
            view(R.id.picture).performClick();
            activity.onUserInteraction();
            view(R.id.quick_fit).performClick();
            assertEquals(1f, view(R.id.picture).getScaleX(), .001f);
            assertFalse(((android.widget.Switch) view(R.id.fill)).isChecked());
            assertTrue(view(R.id.record).isEnabled());
            assertTrue(view(R.id.photo).isEnabled());

            view(R.id.find).performClick();
            waitFor("relative level", () -> !text(R.id.find_value).equals(activity.getString(R.string.signal_missing)));
            save(name + "-finder");
            assertEquals(text(R.id.strength), text(R.id.find_value));
            targets(R.id.tone, R.id.close_picker);
            assertFalse(((android.widget.Switch) view(R.id.tone)).isChecked());
            view(R.id.close_picker).performClick();

            view(R.id.image).performClick();
            assertTrue(view(R.id.gray).isSelected());
            view(R.id.night).performClick();
            assertTrue(view(R.id.night).isSelected());
            view(R.id.heat).performClick();
            view(R.id.contrast).performClick();
            assertTrue(view(R.id.heat).isSelected());
            save(name + "-image");
            targets(R.id.gray, R.id.heat, R.id.night, R.id.steady, R.id.contrast, R.id.fill);
            view(R.id.fill).performClick();
            assertTrue(view(R.id.picture).getClipBounds() != null);
            if (name.endsWith("-es")) save(name + "-fill-preview");
            view(R.id.close_picker).performClick();
            assertTrue(view(R.id.picture).getScaleX() > 1f);
            assertEquals(view(R.id.picture).getScaleX(), view(R.id.picture).getScaleY(), .001f);
            view(R.id.image).performClick();
            view(R.id.fill).performClick();
            view(R.id.gray).performClick();
            view(R.id.close_picker).performClick();
            assertEquals(1f, view(R.id.picture).getScaleX(), .001f);

            view(R.id.channel).performClick();
            save(name + "-channels");
            assertFalse(view(R.id.quick_fit).isShown());
            assertFalse(view(R.id.action_dock).isShown());
            ViewGroup bands = activity.findViewById(R.id.bands);
            ViewGroup grid = activity.findViewById(R.id.channel_grid);
            assertEquals(6, bands.getChildCount());
            assertEquals(8, grid.getChildCount());
            assertTrue(bands.getWidth() <= ((View) bands.getParent()).getWidth());
            for (ViewGroup group : new ViewGroup[] {bands, grid}) {
                for (int i = 0; i < group.getChildCount(); i++) {
                    View item = group.getChildAt(i);
                    int size = Math.round(48 * item.getResources().getDisplayMetrics().density);
                    assertTrue("small picker key " + item, item.getWidth() >= size && item.getHeight() >= size);
                    assertTrue(item.getRight() <= group.getWidth());
                }
            }
            assertTrue(grid.getChildAt(0).isSelected());
            for (int band = 0; band < bands.getChildCount(); band++) {
                View key = bands.getChildAt(band);
                key.performClick();
                assertTrue(key.isSelected());
                for (int i = 0; i < 8; i++) {
                    Channel channel = Channel.ALL.get(band * 8 + i);
                    assertEquals(channel, grid.getChildAt(i).getTag());
                    assertTrue(grid.getChildAt(i).getContentDescription().toString().contains("" + channel.mhz()));
                }
            }
            assertTrue(text(R.id.frequency).startsWith("R1"));
            grid.getChildAt(7).performClick();
            assertFalse(view(R.id.picker).isShown());
            waitFor("selected channel", () -> text(R.id.frequency).contains("L8 · 5621 MHz")
                    && view(R.id.picture).isShown());

            view(R.id.scan).performClick();
            waitFor("scan", () -> text(R.id.status).equals(activity.getString(R.string.scanning)));
            assertTrue(view(R.id.progress).isShown());
            assertFalse(view(R.id.photo).isEnabled());
            assertFalse(view(R.id.record).isEnabled());
            assertFalse(view(R.id.picture).isShown());
            waitFor("result", () -> text(R.id.frequency).contains("R4 · 5769 MHz") && view(R.id.picture).isShown());

            assertTrue(view(R.id.results_page).isShown());
            save(name + "-results");
            ViewGroup choices = activity.findViewById(R.id.candidates);
            assertEquals(2, choices.getChildCount());
            assertTrue(choices.getChildAt(0).isSelected());
            assertTrue(choices.getChildAt(0).getContentDescription().toString().contains("81"));
            assertTrue(choices.getChildAt(1).getContentDescription().toString().contains("46"));
            view(R.id.manual).performClick();
            assertTrue(view(R.id.channel_page).isShown());
            view(R.id.last_scan).performClick();
            choices.getChildAt(1).performClick();
            assertFalse(view(R.id.picker).isShown());
            waitFor("candidate", () -> text(R.id.frequency).contains("R7 · 5880 MHz") && view(R.id.picture).isShown());

            view(R.id.picture).performClick();
            assertFalse(view(R.id.controls).isShown());
            assertTrue(view(R.id.caution).isShown());
            view(R.id.picture).performClick();
            assertTrue(view(R.id.controls).isShown());
            view(R.id.disconnect).performClick();
            assertTrue(view(R.id.welcome).isShown());

            FakeLink link = new FakeLink("STATUS channel=A3 freq=5825\r\nUSBVIDEO on\r\n");
            activity.opened(new Boards(link, null));
            waitFor("no video", () -> text(R.id.status).equals(activity.getString(R.string.no_video)));
            save(name + "-no-signal");
            assertEquals(activity.getString(R.string.signal_missing), text(R.id.strength));
            assertFalse(view(R.id.image).isEnabled());
            view(R.id.find).performClick();
            assertEquals(activity.getString(R.string.signal_missing), text(R.id.find_value));
            view(R.id.close_picker).performClick();
            assertFalse(view(R.id.photo).isEnabled());
            assertFalse(view(R.id.record).isEnabled());
            assertTrue(view(R.id.scan).isEnabled());
            view(R.id.channel).performClick();
            assertTrue(view(R.id.picker).isShown());
            view(R.id.close_picker).performClick();
            // The demo clock advances while the bitmap is drawn. Hold a real scan response here
            // so the evidence shows the search rather than the already completed result.
            view(R.id.scan).performClick();
            waitFor("ongoing scan", () -> text(R.id.status).equals(activity.getString(R.string.scanning)));
            save(name + "-scanning");
            assertTrue(view(R.id.progress).isShown());
            ShadowSystemClock.advanceBy(Duration.ofSeconds(31));
            waitFor("empty results", () -> view(R.id.results_page).isShown());
            assertEquals(activity.getString(R.string.results_empty), text(R.id.results_help));
            assertEquals(0, choices.getChildCount());
            if (name.equals("portrait-es")) save(name + "-empty");
            link.lost = true;
            waitFor("disconnect", () -> view(R.id.welcome).isShown());
            assertEquals(activity.getString(R.string.connection_lost), text(R.id.problem));
            assertFalse(view(R.id.picker).isShown());
        }
    }

    @Test @Config(qualifiers = "en-w412dp-h892dp-port-xhdpi") public void portraitInEnglish() throws Exception {
        visit("portrait-en");
    }

    @Test @Config(qualifiers = "es-w412dp-h892dp-port-xhdpi") public void portraitInSpanish() throws Exception {
        visit("portrait-es");
    }

    @Test @Config(qualifiers = "en-w892dp-h412dp-land-xhdpi") public void landscapeInEnglish() throws Exception {
        visit("landscape-en");
    }

    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi") public void landscapeInSpanish() throws Exception {
        visit("landscape-es");
    }

    @Test @Config(sdk = 28, qualifiers = "es-w640dp-h360dp-land-xhdpi")
    @SuppressWarnings("deprecation")
    public void legacyBackPhotoAndLossOfSignal() throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            FakeLink link = new FakeLink("STATUS channel=F2 freq=5760\r\nUSBVIDEO on\r\n");
            link.rows = true;
            activity.opened(new Boards(link, null));
            waitFor("first row", () -> view(R.id.picture).isShown());
            view(R.id.channel).performClick();
            assertTrue(view(R.id.picker).isShown());
            activity.onBackPressed();
            assertFalse(view(R.id.picker).isShown());
            assertTrue(view(R.id.picture).isShown());
            view(R.id.photo).performClick();
            waitFor("photo saved", () -> text(R.id.notice).equals(activity.getString(R.string.capture_photo_app)));
            File folder = activity.getExternalFilesDir(Environment.DIRECTORY_PICTURES);
            assertEquals(1, folder.listFiles((dir, name) -> name.endsWith(".png")).length);
            assertTrue(view(R.id.photo).isEnabled());

            ShadowSystemClock.advanceBy(Duration.ofSeconds(8));
            waitFor("auto hide", () -> !view(R.id.controls).isShown());
            assertTrue(view(R.id.caution).isShown());
            view(R.id.picture).performClick();
            assertTrue(view(R.id.controls).isShown());
            view(R.id.picture).performClick();
            link.rows = false;
            ShadowSystemClock.advanceBy(Duration.ofSeconds(2));
            waitFor("loss of video", () -> view(R.id.message).isShown() && view(R.id.controls).isShown());
            assertFalse(view(R.id.picture).isShown());
            assertFalse(view(R.id.record).isEnabled());
            link.rows = true;
            waitFor("video restored", () -> view(R.id.picture).isShown() && view(R.id.record).isEnabled());
            activity.onBackPressed();
            assertTrue(view(R.id.welcome).isShown());
        }
    }

    @Test @Config(qualifiers = "es-w360dp-h640dp-port-xhdpi")
    public void waitingForBoardAndWrongFirmware() throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            FakeLink silent = new FakeLink("");
            activity.opened(new Boards(silent, null));
            waitFor("first read", () -> silent.started);
            assertEquals(activity.getString(R.string.identifying), text(R.id.status));
            assertFalse(view(R.id.channel).isEnabled());
            save("compact-identifying");
            ShadowSystemClock.advanceBy(Duration.ofSeconds(13));
            waitFor("unknown board", () -> text(R.id.status).equals(activity.getString(R.string.unknown_board)));
            assertEquals(0, silent.attempts);
            assertFalse(view(R.id.scan).isEnabled());
            save("compact-unknown");
            view(R.id.disconnect).performClick();

            FakeLink old = new FakeLink("STATUS channel=B1 freq=5733\r\n");
            activity.opened(new Boards(old, null));
            waitFor("recognized", () -> text(R.id.status).equals(activity.getString(R.string.no_video)));
            for (int i = 1; i <= 4; i++) {
                int count = i;
                ShadowSystemClock.advanceBy(Duration.ofMillis(3250));
                waitFor("toggle", () -> old.attempts >= count);
            }
            waitFor("no USB firmware", () -> text(R.id.status).equals(activity.getString(R.string.no_usb_video)));
            assertFalse(view(R.id.photo).isEnabled());
            save("compact-firmware");
        }
    }

    /** Only the platform recorder is replaced. There is no H.264 encoder in the test VM. */
    @Implements(value = PictureCapture.class, isInAndroidSdk = false)
    public static final class TestCapture {
        private static TestCapture active;
        private boolean running;
        private PictureCapture.Listener listener;

        @Implementation protected void __constructor__(Context context, Picture picture, PictureCapture.Listener callback) {
            listener = callback;
        }

        @Implementation protected void startRecording() {
            running = true;
            active = this;
        }

        @Implementation protected boolean recording() {
            return running;
        }

        @Implementation protected void stopRecording() {
            running = false;
        }

        void finish(PictureCapture.Result result) {
            running = false;
            listener.captured(result);
        }
    }

    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi", shadows = {TestCapture.class, TestTone.class},
            instrumentedPackages = {"org.espdroid.app.capture", "org.espdroid.app.finder"})
    public void recorderClockAndCompletion() throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            demo(0);
            waitFor("steady video", () -> text(R.id.frame_rate).startsWith("7") && view(R.id.picture).isShown());
            if (!view(R.id.controls).isShown()) view(R.id.picture).performClick();
            view(R.id.record).performClick();
            TestCapture video = TestCapture.active;
            assertTrue(video.running);
            assertEquals(activity.getString(R.string.stop), text(R.id.record));
            assertTrue(view(R.id.record_clock).isShown());
            assertFalse(view(R.id.quick_fit).isShown());
            waitFor("elapsed time", () -> !text(R.id.record_clock).equals("00:00"));
            save("landscape-es-recording");
            if (view(R.id.controls).isShown()) view(R.id.picture).performClick();
            assertTrue(view(R.id.record_clock).isShown());
            assertTrue(view(R.id.caution).isShown());
            view(R.id.picture).performClick();
            view(R.id.record).performClick();
            assertFalse(video.running);
            assertFalse(view(R.id.record_clock).isShown());
            assertFalse(view(R.id.record).isEnabled());
            video.finish(PictureCapture.Result.VIDEO_SAVED);
            assertEquals(activity.getString(R.string.capture_video_gallery), text(R.id.notice));
            assertTrue(view(R.id.record).isEnabled());

            view(R.id.record).performClick();
            video.finish(PictureCapture.Result.FAILED);
            assertFalse(view(R.id.record_clock).isShown());
            assertEquals(activity.getString(R.string.capture_failed), text(R.id.notice));
            view(R.id.record).performClick();
            assertTrue(video.running);
            controller.pause().stop();
            assertFalse(video.running);
        } finally {
            TestCapture.active = null;
        }
    }

    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi") public void keepsTheChosenColors() throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            targets(R.id.colors);
            assertEquals(activity.getColor(R.color.amber), ColorScheme.color(activity, R.attr.controlColor));
            assertEquals(activity.getColor(R.color.cyan), ColorScheme.color(activity, R.attr.signalColor));
            view(R.id.colors).performClick();
            assertTrue(ShadowDialog.getLatestDialog().isShowing());
        }
        for (ColorScheme scheme : ColorScheme.values()) {
            scheme.save(activity);
            try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
                activity = controller.setup().get();
                assertEquals(scheme, ColorScheme.saved(activity));
                int expected = switch (scheme) {
                    case AMBER -> R.color.amber;
                    case AMBER_AND_CYAN -> R.color.cyan;
                    default -> R.color.green;
                };
                assertEquals(activity.getColor(expected), ColorScheme.color(activity, R.attr.signalColor));
                save("colors-" + scheme.name().toLowerCase(java.util.Locale.ROOT) + "-welcome");
                demo(0);
                waitFor("video", () -> text(R.id.frequency).contains("R1") && view(R.id.picture).isShown());
                view(R.id.channel).performClick();
                save("colors-" + scheme.name().toLowerCase(java.util.Locale.ROOT) + "-channels");
            }
        }
    }

    /** Answers with a fixed address, so that no test opens a server or shows the network of the computer. */
    @Implements(value = PictureShare.class, isInAndroidSdk = false)
    public static final class TestShare {
        private static PictureShare.Problem problem;
        private static int watching;
        private static boolean active;
        private PictureShare.Listener listener;

        @Implementation protected void __constructor__(Context context, Picture picture, PictureShare.Listener callback) {
            listener = callback;
        }

        @Implementation protected void start() {
            active = problem == null;
            if (active) listener.sharing("http://192.168.1.5:8080/k7m2pq/");
            else listener.failed(problem);
        }

        @Implementation protected void stop() { active = false; }
        @Implementation protected boolean running() { return active; }
        @Implementation protected int watching() { return watching; }
    }

    private void share(String name) throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            demo(0);
            waitFor("video", () -> text(R.id.frequency).contains("R1") && view(R.id.picture).isShown());
            view(R.id.share).performClick();
            assertFalse("sharing needs a separate tap", TestShare.active);
            save(name + "-share");
            TestShare.problem = PictureShare.Problem.NO_WIFI;
            view(R.id.share_toggle).performClick();
            assertEquals(activity.getString(R.string.share_no_wifi), text(R.id.share_help));
            assertFalse(view(R.id.share_badge).isShown());

            TestShare.problem = null;
            TestShare.watching = 1;
            view(R.id.share_toggle).performClick();
            save(name + "-sharing");
            assertEquals("http://192.168.1.5:8080/k7m2pq/", text(R.id.share_address));
            assertTrue(view(R.id.share_code).isShown());
            targets(R.id.share_toggle);
            view(R.id.close_picker).performClick();
            assertTrue(TestShare.active);
            assertTrue(view(R.id.share_badge).isShown());
            TestShare.watching = 2;
            ShadowLooper.shadowMainLooper().idleFor(Duration.ofMillis(1100));
            assertTrue(text(R.id.share_badge).endsWith("2"));
            save(name + "-shared-video");
            if (view(R.id.controls).isShown()) view(R.id.picture).performClick();
            assertTrue(view(R.id.share_badge).isShown());
            view(R.id.picture).performClick();
            view(R.id.share).performClick();
            view(R.id.share_toggle).performClick();
            assertFalse(TestShare.active);
            assertFalse(view(R.id.share_badge).isShown());

            view(R.id.share_toggle).performClick();
            assertTrue(TestShare.active);
            controller.pause().stop();
            assertFalse(TestShare.active);
        } finally {
            TestShare.problem = null;
            TestShare.active = false;
        }
    }

    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi", shadows = TestShare.class,
            instrumentedPackages = "org.espdroid.app.share")
    public void sharingInLandscape() throws Exception {
        share("landscape-es");
    }

    @Test @Config(qualifiers = "es-w360dp-h640dp-port-xhdpi", shadows = TestShare.class,
            instrumentedPackages = "org.espdroid.app.share")
    public void sharingOnASmallPhone() throws Exception {
        share("compact");
    }

    /** Exercise audio lifecycle without allocating a real Android audio output on the host. */
    @Implements(value = DroneFinder.class, isInAndroidSdk = false)
    public static final class TestTone {
        private static boolean active;
        private static int level;
        private static boolean failed;

        @Implementation protected boolean silent() { return failed; }

        @Implementation protected void start() { active = true; }
        @Implementation protected void stop() { active = false; }
        @Implementation protected boolean running() { return active; }
        @Implementation protected void hear(int strength) { level = strength; }
    }

    @Test @Config(qualifiers = "es-w360dp-h640dp-port-xhdpi", shadows = {TestCapture.class, TestTone.class},
            instrumentedPackages = {"org.espdroid.app.capture", "org.espdroid.app.finder"})
    public void finderKeepsMeterAndAllowsRetryAfterAudioFailure() throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            FakeLink link = new FakeLink("STATUS channel=A3 freq=5825\r\nUSBVIDEO on\r\n"
                    + "FIELD_DIAG t=1 t_ms=10 gain=80 max=83\r\n");
            link.rows = true;
            activity.opened(new Boards(link, null));
            waitFor("video", () -> text(R.id.strength).equals("0") && view(R.id.picture).isShown());
            view(R.id.find).performClick();
            String reading = text(R.id.find_value);
            int weakest = ((TextView) view(R.id.find_value)).getCurrentTextColor();
            assertEquals(new SignalScale(activity).color(0), weakest);
            assertNotEquals(new SignalScale(activity).color(100), weakest);
            TestTone.failed = true;
            view(R.id.tone).performClick();
            ShadowLooper.shadowMainLooper().idleFor(Duration.ofMillis(400));
            assertFalse(TestTone.active);
            assertEquals(reading, text(R.id.find_value));
            assertEquals(activity.getString(R.string.finder_silent), text(R.id.find_hint));
            save("compact-no-audio");
            TestTone.failed = false;
            view(R.id.tone).performClick();
            ShadowLooper.shadowMainLooper().idleFor(Duration.ofMillis(400));
            assertTrue(TestTone.active);
            assertEquals(activity.getString(R.string.finder_hint), text(R.id.find_hint));
            view(R.id.close_picker).performClick();
            assertFalse(TestTone.active);
        } finally {
            TestTone.failed = false;
        }
    }

    @Test @Config(qualifiers = "es-w360dp-h640dp-port-xhdpi", shadows = {TestCapture.class, TestTone.class},
            instrumentedPackages = {"org.espdroid.app.capture", "org.espdroid.app.finder"})
    public void offersSizesOnlyIfTheFirmwareHasThem() throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            for (String size : new String[] {"", " 160x144/120 4bit mode=fast auto=1 test=0"}) {
                FakeLink link = new FakeLink("STATUS channel=A3 freq=5825\r\nUSBVIDEO on" + size + "\r\n");
                link.rows = true;
                activity.opened(new Boards(link, null));
                waitFor("video", () -> view(R.id.picture).isShown());
                view(R.id.image).performClick();
                assertTrue(((android.widget.Switch) view(R.id.true_color)).isChecked());
                assertEquals(!size.isEmpty(), view(R.id.size_fast).isShown());
                if (!size.isEmpty()) {
                    save("sizes-es");
                    targets(R.id.size_fast, R.id.size_detail, R.id.true_color);
                    assertTrue(view(R.id.size_fast).isSelected());
                    assertFalse(view(R.id.size_detail).isSelected());
                    view(R.id.size_detail).performClick();
                    waitFor("key for the next size", () -> link.keys.contains("P"));
                }
                view(R.id.close_picker).performClick();
                view(R.id.disconnect).performClick();
            }
        }
    }

    @Test @Config(qualifiers = "es-w360dp-h640dp-port-xhdpi", shadows = {TestCapture.class, TestTone.class},
            instrumentedPackages = {"org.espdroid.app.capture", "org.espdroid.app.finder"})
    public void finderIsOptInAndSettingsSurviveReconnection() throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            String status = "STATUS channel=A3 freq=5825\r\nUSBVIDEO on\r\n";
            FakeLink link = new FakeLink(status + "FIELD_DIAG t=1 t_ms=10 gain=80 max=83\r\n");
            link.rows = true;
            activity.opened(new Boards(link, null));
            waitFor("video with zero strength", () -> text(R.id.strength).equals("0") && view(R.id.picture).isShown());
            view(R.id.find).performClick();
            assertFalse(TestTone.active);
            view(R.id.tone).performClick();
            assertTrue(TestTone.active);
            assertEquals(0, TestTone.level);
            ShadowSystemClock.advanceBy(Duration.ofMillis(3500));
            waitFor("silent without a measurement", () -> TestTone.level < 0);
            assertEquals(activity.getString(R.string.signal_missing), text(R.id.find_value));
            view(R.id.close_picker).performClick();
            assertFalse(TestTone.active);
            view(R.id.image).performClick();
            view(R.id.night).performClick();
            view(R.id.contrast).performClick();
            view(R.id.steady).performClick();
            view(R.id.fill).performClick();
            view(R.id.close_picker).performClick();
            view(R.id.disconnect).performClick();
            FakeLink second = new FakeLink(status);
            second.rows = true;
            activity.opened(new Boards(second, null));
            waitFor("reconnect", () -> view(R.id.picture).isShown());
            view(R.id.image).performClick();
            assertTrue(view(R.id.night).isSelected());
            assertFalse(((android.widget.Switch) view(R.id.contrast)).isChecked());
            assertFalse(((android.widget.Switch) view(R.id.steady)).isChecked());
            assertFalse(((android.widget.Switch) view(R.id.fill)).isChecked());
            view(R.id.close_picker).performClick();
            view(R.id.find).performClick();
            assertFalse(TestTone.active);
            view(R.id.tone).performClick();
            assertTrue(TestTone.active);
            controller.pause().stop();
            assertFalse(TestTone.active);
        }
    }

    private static final class FakeLink implements Link {
        private byte[] message;
        private final byte[] line = RowPacket.build(new VideoRow(1, 0, 320, 240, false, true, new byte[320]));
        volatile boolean started;
        volatile boolean rows;
        volatile boolean lost;
        volatile int attempts;
        volatile String keys = "";

        FakeLink(String text) {
            message = text.getBytes(StandardCharsets.US_ASCII);
        }

        @Override public int read(byte[] buffer) throws IOException {
            started = true;
            if (lost) throw new IOException("unplugged");
            if (message == null) {
                LockSupport.parkNanos(5_000_000L);
                if (!rows) return 0;
                System.arraycopy(line, 0, buffer, 0, line.length);
                return line.length;
            }
            int length = message.length;
            System.arraycopy(message, 0, buffer, 0, length);
            message = null;
            return length;
        }

        @Override public void write(byte[] data) {
            if (data[0] == 'V') attempts++;
            keys += (char) data[0];
        }
        @Override public void close() {}
    }
}

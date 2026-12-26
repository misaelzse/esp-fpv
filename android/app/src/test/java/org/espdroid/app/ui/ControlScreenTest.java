package org.espdroid.app.ui;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.widget.CheckBox;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Semaphore;
import java.util.function.LongConsumer;
import org.espdroid.app.R;
import org.espdroid.app.boards.Boards;
import org.espdroid.app.demo.DemoControl;
import org.espdroid.app.demo.DemoReceiver;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowChoreographer;

/** Controls the simulated drone with touches on the real screen. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 35)
public final class ControlScreenTest extends ScreenTest {
    private final List<Step> steps = new ArrayList<>();

    /** Lets the thread of a board read once, after waiting until it asks to. The clock moves with each read. */
    private static final class Step {
        private static final long PATIENCE_NS = 500_000_000;

        private final Semaphore turn = new Semaphore(0);
        private boolean reading = true;

        void take(long milliseconds) {
            turn.acquireUninterruptibly();
            SystemClock.sleep(milliseconds);
        }

        /** A board without a session does not read, so it is only waited for while it does. */
        void give() throws InterruptedException {
            long limit = System.nanoTime() + PATIENCE_NS;
            while (reading && !turn.hasQueuedThreads() && System.nanoTime() < limit) Thread.sleep(0, 100_000);
            reading = turn.hasQueuedThreads();
            if (reading) turn.release();
        }

        void free() {
            turn.release(1 << 20);
        }
    }

    /** Without this, every frame of an animation would move the clock. */
    @Before public void onlyTheBoardsMoveTheClock() {
        ShadowChoreographer.setPaused(true);
        ShadowChoreographer.setFrameDelay(Duration.ofMillis(15));
    }

    @Override protected void waitForThreads() throws InterruptedException {
        for (Step step : steps) step.give();
        Thread.sleep(0, 100_000);
    }

    /** A jump of the clock would look like a phone that stopped sending commands, and the board would end the session. */
    @Override protected void settle() throws InterruptedException {
        if (!view(R.id.hint).isShown()) {
            super.settle();
            return;
        }
        long until = SystemClock.elapsedRealtime() + 180;
        waitFor("a still screen", () -> SystemClock.elapsedRealtime() >= until);
    }

    @Override protected String describe() {
        return super.describe() + " / " + text(R.id.hint) + " / " + text(R.id.drone_values) + " / "
                + (view(R.id.control_problem).isShown() ? text(R.id.control_problem) : "running at "
                + SystemClock.elapsedRealtime() + " ms");
    }

    private LongConsumer paced() {
        Step step = new Step();
        steps.add(step);
        return step::take;
    }

    private DemoControl control() {
        return new DemoControl(SystemClock::elapsedRealtime, paced());
    }

    private DemoReceiver video() {
        return new DemoReceiver(SystemClock::elapsedRealtime, paced());
    }

    private void touch(int id, int action, float x, float y) {
        View target = view(id);
        MotionEvent event = MotionEvent.obtain(0, 0, action, target.getWidth() * x, target.getHeight() * y, 0);
        target.dispatchTouchEvent(event);
        event.recycle();
    }

    private void waitForText(int id, int expected) throws InterruptedException {
        waitFor(activity.getString(expected), () -> text(id).equals(activity.getString(expected)));
    }

    private void start() throws InterruptedException {
        assertFalse(view(R.id.start_control).isEnabled());
        ((CheckBox) view(R.id.safe)).setChecked(true);
        view(R.id.start_control).performClick();
        assertFalse(view(R.id.control_setup).isShown());
        assertFalse(view(R.id.arm).isEnabled());
        waitForText(R.id.hint, R.string.control_searching);
    }

    private void apart(int... ids) {
        for (int a : ids) {
            for (int b : ids) {
                View one = view(a);
                View other = view(b);
                if (a >= b || !one.isShown() || !other.isShown()) continue;
                boolean overlap = one.getLeft() < other.getRight() && other.getLeft() < one.getRight()
                        && one.getTop() < other.getBottom() && other.getTop() < one.getBottom();
                assertFalse(one + " covers " + other, overlap);
            }
        }
    }

    private void drive(String name, boolean withVideo) throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            activity.opened(new Boards(withVideo ? video() : null, control()));
            if (withVideo) {
                waitFor("video", () -> view(R.id.picture).isShown() && text(R.id.frame_rate).startsWith("7"));
                if (!view(R.id.controls).isShown()) view(R.id.picture).performClick();
                save(name + "-offer");
                targets(R.id.drive);
                view(R.id.drive).performClick();
                assertFalse(view(R.id.controls).isShown());
            }
            save(name + "-setup");
            targets(R.id.safe, R.id.start_control, R.id.cancel_control, R.id.leave_control);
            start();
            save(name + "-searching");
            waitForText(R.id.hint, R.string.arm_ready);
            targets(R.id.arm, R.id.mode, R.id.stop_control, R.id.left_stick, R.id.right_stick);
            apart(R.id.arm, R.id.left_stick, R.id.right_stick);
            apart(R.id.control_keys, R.id.left_stick, R.id.right_stick, R.id.hint, R.id.reading, R.id.attitude,
                    R.id.leave_control);
            assertEquals(!withVideo, view(R.id.attitude).isShown());
            assertEquals(withVideo, view(R.id.picture).isShown());

            touch(R.id.right_stick, MotionEvent.ACTION_DOWN, .75f, .35f);
            waitForText(R.id.hint, R.string.arm_sticks);
            save(name + "-moving");
            touch(R.id.right_stick, MotionEvent.ACTION_UP, .75f, .35f);
            waitForText(R.id.hint, R.string.arm_ready);

            touch(R.id.arm, MotionEvent.ACTION_DOWN, .5f, .5f);
            waitForText(R.id.hint, R.string.arm_holding);
            waitForText(R.id.drone_status, R.string.drone_armed);
            assertEquals(activity.getString(R.string.arm_active), text(R.id.arm));
            save(name + "-armed");
            touch(R.id.arm, MotionEvent.ACTION_UP, .5f, .5f);
            waitForText(R.id.drone_status, R.string.drone_disarmed);
            waitForText(R.id.hint, R.string.arm_ready);

            view(R.id.stop_control).performClick();
            assertTrue(view(R.id.control_setup).isShown());
            assertFalse("each session needs a new confirmation", ((CheckBox) view(R.id.safe)).isChecked());
            start();
            waitForText(R.id.hint, R.string.arm_ready);
            activity.onWindowFocusChanged(false);
            assertTrue(view(R.id.control_setup).isShown());
            view(R.id.leave_control).performClick();
            assertFalse(view(R.id.control).isShown());
            assertEquals(withVideo, view(R.id.controls).isShown());
            assertEquals(!withVideo, view(R.id.welcome).isShown());
            assertEquals(withVideo, view(R.id.caution).isShown());
        } finally {
            for (Step step : steps) step.free();
            steps.clear();
        }
    }

    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi") public void controlAloneInLandscape() throws Exception {
        drive("control-landscape-es", false);
    }

    @Test @Config(qualifiers = "en-w412dp-h892dp-port-xhdpi") public void controlAloneInPortrait() throws Exception {
        drive("control-portrait-en", false);
    }

    @Test @Config(qualifiers = "es-w360dp-h640dp-port-xhdpi") public void controlAloneOnASmallPhone() throws Exception {
        drive("control-compact-es", false);
    }

    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi") public void bothBoardsInLandscape() throws Exception {
        drive("both-landscape-es", true);
    }

    @Test @Config(qualifiers = "es-w412dp-h892dp-port-xhdpi") public void bothBoardsInPortrait() throws Exception {
        drive("both-portrait-es", true);
    }

    @Test @Config(qualifiers = "es-w640dp-h360dp-land-xhdpi") public void bothBoardsOnASmallPhone() throws Exception {
        drive("both-compact-es", true);
    }

    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi") public void theVideoJoinsWithoutStoppingTheControl()
            throws Exception {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            activity.opened(new Boards(null, control()));
            start();
            waitForText(R.id.hint, R.string.arm_ready);
            activity.opened(new Boards(video(), null));
            assertFalse(view(R.id.control_setup).isShown());
            waitFor("video", () -> view(R.id.picture).isShown());
            assertEquals(activity.getString(R.string.arm_ready), text(R.id.hint));
            assertFalse(view(R.id.controls).isShown());
            assertFalse(view(R.id.attitude).isShown());
        } finally {
            for (Step step : steps) step.free();
            steps.clear();
        }
    }

    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi") public void thePlacesOfTheDemo() {
        try (ActivityController<ViewerActivity> controller = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = controller.setup().get();
            demo(1);
            assertTrue(view(R.id.control_setup).isShown());
            view(R.id.cancel_control).performClick();
            assertTrue(view(R.id.welcome).isShown());
            demo(2);
            assertTrue(view(R.id.screen).isShown());
            assertEquals(View.VISIBLE, view(R.id.drive).getVisibility());
            view(R.id.disconnect).performClick();
            demo(0);
            assertEquals(View.GONE, view(R.id.drive).getVisibility());
        }
    }
}

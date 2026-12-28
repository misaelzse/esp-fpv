package org.espdroid.app.ui;

import static org.junit.Assert.*;
import android.os.SystemClock;
import android.app.AlertDialog;
import android.widget.EditText;
import org.espdroid.app.boards.BoardProbe;
import org.robolectric.shadows.ShadowAlertDialog;
import android.view.View;
import android.widget.CheckBox;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.locks.LockSupport;
import org.espdroid.app.R;
import org.espdroid.app.boards.Boards;
import org.espdroid.app.demo.DemoMonitor;
import org.espdroid.app.demo.DemoReceiver;
import org.espdroid.app.receiver.Link;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 35)
public class MonitorScreenTest extends ScreenTest {
    // Sleeping on Robolectric's virtual clock in a second worker can advance it
    // faster than the test looper, continually posting frames inside idleFor().
    private static void pace(long interval) { LockSupport.parkNanos(4_000_000L); }

    @Override protected void waitForThreads() throws InterruptedException {
        Thread.sleep(3);
        org.robolectric.shadows.ShadowLooper.shadowMainLooper().idleFor(java.time.Duration.ofMillis(32));
    }

    @Override protected void settle() throws InterruptedException {
        // Keep supply of demo frames in sync with the UI instead of advancing
        // the looper through an entire animation with the worker parked.
        for (int i=0; i<8; i++) waitForThreads();
    }

    private void exercise(String prefix) throws Exception {
        try (ActivityController<ViewerActivity> ctl = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = ctl.setup().get();
            activity.opened(new Boards(null, null, new DemoMonitor(MonitorScreenTest::pace), null));
            waitFor("stationary aircraft", () -> text(R.id.monitor_mode).equals("ANGL*"));
            assertTrue(text(R.id.monitor_power).startsWith("0"));
            assertTrue(view(R.id.monitor_panel).isShown());
            assertFalse(view(R.id.control).isShown());
            assertFalse(view(R.id.drive).isShown());
            assertFalse(view(R.id.monitor_return).isShown());
            save(prefix + "-monitor");
            assertEquals(describe(), "ANGL*", text(R.id.monitor_mode));
            assertTrue(text(R.id.monitor_signal).contains("93"));
            assertTrue(text(R.id.monitor_sb).contains("1503"));
            targets(R.id.monitor_disconnect);
            activity.opened(new Boards(new DemoReceiver(SystemClock::elapsedRealtime, MonitorScreenTest::pace), null));
            waitFor("video", () -> view(R.id.picture).isShown());
            save(prefix + "-hud");
            targets(R.id.monitor_badge);
            view(R.id.monitor_badge).performClick();
            waitFor("monitor", () -> view(R.id.monitor_return).isShown());
            view(R.id.monitor_return).performClick();
            assertTrue(view(R.id.screen).isShown());
            view(R.id.monitor_badge).performClick();
            view(R.id.monitor_disconnect).performClick();
            assertFalse(view(R.id.monitor_panel).isShown());
            assertFalse(view(R.id.monitor_badge).isShown());
            assertTrue(view(R.id.picture).isShown());
            view(R.id.disconnect).performClick();
        }
    }
    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi") public void wide() throws Exception {
        exercise("c6-wide-es");
    }
    @Test @Config(qualifiers = "en-w360dp-h640dp-port-xhdpi") public void portrait() throws Exception {
        exercise("c6-small-en");
    }
    private static final class Tx implements Link {
        volatile String commands = "";
        String reply = "";
        final String kind;
        boolean paired, fail;
        Tx(String kind, boolean paired) { this.kind = kind; this.paired = paired; }
        public boolean serialBridge() { return kind.equals("8266"); }
        public void write(byte[] b) {
            String line = new String(b, StandardCharsets.US_ASCII);
            commands += line.startsWith("ELRSPHRASE ") ? "setup\n" : line;
            reply = switch (line) {
                case "ID?\n" -> (serialBridge() ? BoardProbe.ESP8266_ID : BoardProbe.C6_ID) + "\n";
                case "CONTROLS?\n" -> kind.equals("c3") ? "CONTROLS 1\n" : "ERR command\n";
                case "ELRSUID?\n" -> paired ? "ELRSUID SET\n" : "ELRSUID NONE\n";
                case "ELRSPHRASE wired example\n" -> {
                    assertFalse(paired);
                    if (!fail) paired = true;
                    yield fail ? "ERR setup\n" : "OK\n";
                }
                case "WATCH 600\n" -> "WATCHING\n";
                default -> "";
            };
        }
        public int read(byte[] b) {
            if (reply.isEmpty()) { LockSupport.parkNanos(3_000_000); return 0; }
            int n = reply.length();
            System.arraycopy(reply.getBytes(StandardCharsets.US_ASCII),0,b,0,n);
            reply = "";
            return n;
        }
        public void close() {}
    }

    private void link(int id) throws Exception {
        view(id).performClick();
        settle();
        AlertDialog dialog = ShadowAlertDialog.getLatestAlertDialog();
        assertTrue(dialog.isShowing());
        EditText entry = dialog.findViewById(R.id.link_phrase);
        assertFalse(entry.isSaveEnabled());
        assertEquals(0, entry.length());
        entry.setText("   ");
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        assertTrue(dialog.isShowing());
        assertNotNull(entry.getError());
        entry.setText("wired example");
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        assertEquals(0,entry.length());
    }

    @Test @Config(qualifiers = "es-w392dp-h844dp-port-xhdpi")
    public void newC6CanLinkBeforeListeningWithoutSendingControl() throws Exception {
        try (ActivityController<ViewerActivity> ctl = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = ctl.setup().get();
            Tx board = new Tx("c6",false);
            activity.opened(new Boards(null, null, board, null));
            waitFor("offer link", () -> view(R.id.monitor_pair).isShown());
            settle();
            assertEquals("ELRSUID?\n",board.commands);
            assertEquals("Enlazar",text(R.id.monitor_pair));
            save("link-c6-es");
            link(R.id.monitor_pair);
            waitFor("only listen", () -> board.commands.endsWith("WATCH 600\n"));
            assertEquals("ELRSUID?\nID?\nELRSUID?\nsetup\nELRSUID?\nWATCH 600\n", board.commands);
            waitFor("hide link", () -> !view(R.id.monitor_pair).isShown());
            view(R.id.monitor_disconnect).performClick();
        }
    }

    private void linkTx(String kind) throws Exception {
        try (ActivityController<ViewerActivity> ctl = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = ctl.setup().get();
            Tx board = new Tx(kind,false);
            boolean bridge = board.serialBridge();
            activity.opened(new Boards(null, bridge ? null : board, null, bridge ? board : null));
            waitFor("offer link", () -> view(R.id.tx_pair).isEnabled() && text(R.id.tx_pair).equals("Enlazar"));
            assertFalse(view(R.id.start_control).isShown());
            String query = (bridge ? "ID?\n" : "CONTROLS?\n") + "ELRSUID?\n";
            assertEquals(query, board.commands);
            save("link-"+kind+"-es");
            if (bridge) {
                board.fail=true;
                link(R.id.tx_pair);
                waitFor("empty after refusal", () -> view(R.id.control_problem).isShown());
                assertFalse(view(R.id.start_control).isShown());
                board.fail=false;
            }
            link(R.id.tx_pair);
            waitFor("profile ready", () -> view(R.id.safe).isShown());
            assertFalse(view(R.id.tx_pair).isEnabled());
            assertFalse(view(R.id.start_control).isEnabled());
            assertTrue(board.commands.endsWith(query+"setup\nELRSUID?\n"));
            assertFalse(board.commands.contains("BENCH65"));
        }
    }
    @Test @Config(qualifiers = "es-w392dp-h844dp-port-xhdpi")
    public void newC3LinkIsLocalAndDisarmed() throws Exception { linkTx("c3"); }
    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi")
    public void new8266LinkCanRetryAfterFlashRefusal() throws Exception { linkTx("8266"); }

    @Test @Config(qualifiers = "es-w892dp-h412dp-land-xhdpi") public void switchBeforeUseAndOnlyStartOne() throws Exception {
        try (ActivityController<ViewerActivity> ctl = Robolectric.buildActivity(ViewerActivity.class)) {
            activity = ctl.setup().get();
            Tx first = new Tx("c3",true), second = new Tx("8266",true);
            activity.opened(new Boards(null, first, null, second));
            assertTrue(text(R.id.tx_title).contains("C3"));
            waitFor("C3 ready",() -> view(R.id.safe).isShown());
            view(R.id.safe).performClick();
            assertTrue(((CheckBox)view(R.id.safe)).isChecked());
            view(R.id.switch_tx).performClick();
            assertFalse(((CheckBox)view(R.id.safe)).isChecked());
            assertTrue(text(R.id.tx_title).contains("8266"));
            waitFor("ESP8266 ready",() -> view(R.id.safe).isShown());
            assertEquals("CONTROLS?\nELRSUID?\nID?\nELRSUID?\n", first.commands + second.commands);
            settle();
            save("tx-choice-es");
            view(R.id.safe).performClick();
            view(R.id.start_control).performClick();
            waitFor("chosen transmitter", () -> second.commands.contains("BENCH65"));
            assertEquals("CONTROLS?\nELRSUID?\n", first.commands);
            assertFalse(view(R.id.arm).isShown());
            assertFalse(view(R.id.switch_tx).isShown());
            view(R.id.stop_control).performClick();
            view(R.id.leave_control).performClick();
        }
    }
}

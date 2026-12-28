package org.espdroid.app.control;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeMap;
import java.util.function.UnaryOperator;
import org.espdroid.app.control.ControlState.Arm;
import org.espdroid.app.control.ControlState.Phase;
import org.espdroid.app.demo.DemoControl;
import org.espdroid.app.receiver.Link;
import org.junit.Test;

/** Runs whole sessions on a clock that only moves when the session waits for the board. */
public final class ControlSessionTest implements ControlSession.Listener {
    private final TreeMap<Long, Runnable> plan = new TreeMap<>();
    private final List<ControlState> states = new ArrayList<>();
    private final List<String> sent = new ArrayList<>();
    private ControlSession session;
    private boolean screen = true;
    private boolean closed;
    private long now;
    private ControlEnd end;

    @Override public void changed(ControlState state) {
        states.add(state);
    }

    @Override public void ended(ControlEnd reason) {
        assertEquals("ended twice", null, end);
        end = reason;
    }

    private void pass(long milliseconds) {
        now += milliseconds;
        if (screen) session.screenAlive();
        while (!plan.isEmpty() && plan.firstKey() <= now) plan.pollFirstEntry().getValue().run();
    }

    private void at(long time, Runnable action) {
        plan.put(time, action);
    }

    private void run(Link board) { run(board, false); }

    private void run(Link board, boolean bridge) {
        session = new ControlSession(new Link() {
            @Override public boolean serialBridge() { return bridge; }
            @Override public int read(byte[] buffer) throws IOException {
                return board.read(buffer);
            }

            @Override public void write(byte[] data) throws IOException {
                sent.add(new String(data, StandardCharsets.US_ASCII).trim());
                board.write(data);
            }

            @Override public void close() {
                closed = true;
            }
        }, this, () -> now);
        session.run();
    }

    @Test public void esp8266AlwaysSendsDisarmedFrames() {
        at(6000, () -> session.press(true));
        at(8200, () -> session.press(false));
        at(9800, () -> session.stop());
        run(new DemoControl(() -> now, this::pass), true);
        assertEquals(ControlEnd.STOPPED, end);
        assertTrue(states.stream().anyMatch(s -> s.phase()==Phase.CONTROLLING));
        assertEquals(0, armed());
        for (String line : sent) if (line.startsWith("B2 ")) assertTrue(line.endsWith(" 0"));
    }

    private void runDemo() {
        run(new DemoControl(() -> now, this::pass));
    }

    private ControlState last() {
        return states.get(states.size() - 1);
    }

    private long armed() {
        long times = 0;
        Arm before = Arm.OFF;
        for (ControlState state : states) {
            if (state.arm() == Arm.ON && before != Arm.ON) times++;
            before = state.arm();
        }
        return times;
    }

    /** A board without a drone. It answers every command with the line that `answer` gives for its number. */
    private Link board(String greeting, UnaryOperator<String> answer) {
        return new Link() {
            private String waiting = "";

            @Override public int read(byte[] buffer) {
                pass(10);
                byte[] bytes = waiting.getBytes(StandardCharsets.US_ASCII);
                waiting = "";
                System.arraycopy(bytes, 0, buffer, 0, bytes.length);
                return bytes.length;
            }

            @Override public void write(byte[] data) {
                String line = new String(data, StandardCharsets.US_ASCII).trim();
                waiting += line.equals("BENCH65") ? greeting
                        : line.equals("STOP") ? "BEND 0 0 0 0 0\n" : answer.apply(line.split(" ")[1].replaceFirst("^0+", ""));
            }

            @Override public void close() {}
        };
    }

    @Test public void movesTheDroneOnceItAnswers() {
        at(500, () -> session.move(new Sticks(1, 0, 0, .5)));
        at(6000, () -> session.move(Sticks.REST));
        at(7000, () -> session.stop());
        runDemo();
        assertEquals(ControlEnd.STOPPED, end);
        assertEquals(Phase.CONNECTING, states.get(0).phase());
        assertEquals(Phase.CONTROLLING, last().phase());
        assertTrue(last().drone().connected());
        assertEquals("STOP", sent.get(sent.size() - 1));
        assertFalse("the next session needs the link", closed);
        int first = 0;
        while (!sent.get(first).contains(" 1700 1500 1500 1097 ")) first++;
        for (String line : sent.subList(1, first)) assertTrue(line, line.endsWith(" 1500 1500 1500 1000 0 0"));
        assertTrue("moved before the drone answered", first > 15);
        assertTrue(states.stream().anyMatch(s -> s.drone().attitude() != null && s.drone().attitude().roll() > 5));
    }

    @Test public void armsOnlyWhileTheFingerStays() {
        at(5000, () -> session.press(true));
        at(6500, () -> assertEquals(Arm.ON, last().arm()));
        at(6600, () -> session.press(false));
        at(6900, () -> assertEquals(Arm.OFF, last().arm()));
        at(9000, () -> assertEquals(ArmBlock.NONE, last().armBlock()));
        at(9500, () -> session.stop());
        runDemo();
        assertEquals(ControlEnd.STOPPED, end);
        assertEquals(1, armed());
        assertTrue(states.stream().anyMatch(s -> s.arm() == Arm.HOLDING));
        assertTrue(states.stream().anyMatch(s -> s.drone().status() == DroneReading.Status.ARMED));
        assertTrue(states.stream().anyMatch(s -> s.armBlock() == ArmBlock.WAITING_FOR_DISARM));
    }

    @Test public void aShortPressDoesNotArm() {
        at(5000, () -> session.press(true));
        at(5400, () -> session.press(false));
        at(7000, () -> session.stop());
        runDemo();
        assertEquals(ControlEnd.STOPPED, end);
        assertEquals(0, armed());
    }

    @Test public void aPressThatOutlivesTheLimitNeedsARelease() {
        at(5000, () -> session.press(true));
        at(12000, () -> assertEquals(Arm.OFF, last().arm()));
        at(12100, () -> session.press(false));
        at(13500, () -> session.press(true));
        at(14700, () -> assertEquals(Arm.ON, last().arm()));
        at(14800, () -> session.stop());
        runDemo();
        assertEquals(ControlEnd.STOPPED, end);
        assertEquals(2, armed());
    }

    @Test public void aMovedStickKeepsItDisarmed() {
        at(5000, () -> session.move(new Sticks(0, 0, 0, .4)));
        at(5500, () -> session.press(true));
        at(6000, () -> assertEquals(ArmBlock.STICKS_NOT_AT_REST, last().armBlock()));
        at(8000, () -> session.stop());
        runDemo();
        assertEquals(ControlEnd.STOPPED, end);
        assertEquals(0, armed());
        assertFalse(sent.stream().anyMatch(line -> line.startsWith("B2") && line.endsWith(" 1")));
    }

    @Test public void endsWhenTheScreenStopsResponding() {
        at(5000, () -> screen = false);
        runDemo();
        assertEquals(ControlEnd.SCREEN_STALLED, end);
        assertEquals("STOP", sent.get(sent.size() - 1));
        assertTrue("" + now, now < 5400);
    }

    @Test public void saysWhyABoardCannotControl() {
        run(board("ERR command\n", line -> ""));
        assertEquals(ControlEnd.WRONG_FIRMWARE, end);
        end = null;
        run(board("ERR bench\n", line -> ""));
        assertEquals(ControlEnd.NOT_PAIRED, end);
        end = null;
        run(board("", line -> ""));
        assertEquals(ControlEnd.WRONG_FIRMWARE, end);
    }

    @Test public void givesUpWithoutADrone() {
        run(board("BENCH65 READY 2\n", number -> "BA2 " + number + " 0 0 0 link 0\n"));
        assertEquals(ControlEnd.DRONE_NOT_FOUND, end);
        assertEquals(ControlSession.SEARCH_MS, now, 700);
    }

    @Test public void aMissingOrWrongAnswerEndsIt() {
        run(board("BENCH65 READY 2\n", number -> number.equals("9") ? "" : "BA2 " + number + " 0 0 0 link 0\n"));
        assertEquals(ControlEnd.CONNECTION_LOST, end);
        end = null;
        run(board("BENCH65 READY 2\n", number -> "BA2 7 0 0 0 link 0\n"));
        assertEquals(ControlEnd.CONNECTION_LOST, end);
        end = null;
        run(board("BENCH65 READY 2\n", number -> "BA2 " + number + " 1 1 1 ready 900\n"));
        assertEquals("claims to arm without being asked", ControlEnd.CONNECTION_LOST, end);
    }

    @Test public void aDroneThatIsArmedByItselfEndsIt() {
        run(board("BENCH65 READY 2\n", number -> "BL " + number + " 60 0 90 28 1\nBF ANGL\nBA2 " + number + " 1 0 0 mode 0\n"));
        assertEquals(ControlEnd.ARMED_UNEXPECTEDLY, end);
        assertEquals("STOP", sent.get(sent.size() - 1));
    }

    @Test public void theBoardHasTheLastWord() {
        run(board("BENCH65 READY 2\n", number -> number.equals("5") ? "BEND 5 0 0 0 0\n" : "BA2 " + number + " 0 0 0 link 0\n"));
        assertEquals(ControlEnd.ENDED_BY_BOARD, end);
        assertFalse(sent.contains("STOP"));
    }
}

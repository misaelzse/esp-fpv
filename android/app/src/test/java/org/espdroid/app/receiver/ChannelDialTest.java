package org.espdroid.app.receiver;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.HashSet;
import java.util.Set;
import org.junit.Test;

public final class ChannelDialTest {
    private final ChannelDial dial = new ChannelDial();

    @Test public void theTableHoldsEveryChannelOnce() {
        Set<String> names = new HashSet<>();
        for (Channel channel : Channel.ALL) assertTrue(names.add(channel.name()));
        assertEquals(48, names.size());
        assertEquals(5800, Channel.named("F4").mhz());
        assertNull(Channel.named("Z9"));
        assertEquals("R1", Channel.named("R8").nextInBand().name());
        assertEquals("R8", Channel.named("L8").nextBand().name());
    }

    @Test public void reachesAnyChannelFromAnyOther() {
        for (Channel from : Channel.ALL) {
            for (Channel to : Channel.ALL) {
                Channel at = from;
                dial.select(to);
                int presses = 0;
                for (ReceiverKey key; (key = dial.next(0, at.name())) != null; presses++) {
                    at = key == ReceiverKey.NEXT_BAND ? at.nextBand() : at.nextInBand();
                }
                assertEquals(to, at);
                assertTrue(presses <= 12);
            }
        }
    }

    @Test public void waitsForEachChangeAndGivesUpOnASilentBoard() {
        dial.select(Channel.named("R3"));
        assertEquals(ReceiverKey.NEXT_CHANNEL, dial.next(0, "R1"));
        assertNull(dial.next(1999, "R1"));
        assertEquals(ReceiverKey.NEXT_CHANNEL, dial.next(2000, "R1"));
        assertEquals(ReceiverKey.NEXT_CHANNEL, dial.next(4000, "R1"));
        assertNull(dial.next(6000, "R1"));
        assertNull(dial.target());
    }

    @Test public void asksWhereItIsWhenItDoesNotKnow() {
        dial.select(Channel.named("R2"));
        assertEquals(ReceiverKey.STATUS, dial.next(0, ""));
        assertEquals(ReceiverKey.NEXT_CHANNEL, dial.next(10, "R1"));
        assertNull(dial.next(20, "R2"));
    }
}

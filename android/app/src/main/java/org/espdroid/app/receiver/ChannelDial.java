package org.espdroid.app.receiver;

/** Reaches a channel with the only two keys the firmware has for it: next band and next channel in the band. */
final class ChannelDial {
    static final long ANSWER_MS = 2000;
    static final int MAX_SILENCES = 3;

    private Channel target;
    private String pressedOn;
    private long pressedAt;
    private int silences;

    void select(Channel channel) {
        target = channel;
        pressedOn = null;
        silences = 0;
    }

    /** The channel it is going to, or null. */
    Channel target() {
        return target;
    }

    /** The key to press now, or null. One at a time: each has to change the channel before the next. */
    ReceiverKey next(long now, String current) {
        if (target == null) return null;
        if (target.name().equals(current)) {
            target = null;
            return null;
        }
        if (current.equals(pressedOn)) {
            if (now - pressedAt < ANSWER_MS) return null;
            if (++silences == MAX_SILENCES) {
                target = null;
                return null;
            }
        } else {
            silences = 0;
        }
        pressedOn = current;
        pressedAt = now;
        Channel from = Channel.named(current);
        if (from == null) return ReceiverKey.STATUS; /* the answer says where it is */
        return from.band() == target.band() ? ReceiverKey.NEXT_CHANNEL : ReceiverKey.NEXT_BAND;
    }
}

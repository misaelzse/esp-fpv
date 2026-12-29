package org.espdroid.app.receiver;

import java.util.List;

/**
 * Reaches a picture size with the only two keys the firmware has for it: back to automatic, and the next one. Each
 * press waits for its answer, because pressing twice would pass the size.
 */
final class SizeDial {
    static final long ASK_MS = 1500;
    static final long GIVE_UP_MS = 4000;
    private static final List<String> ORDER = List.of(ReceiverText.AUTOMATIC, "fast", "normal", "sharp");

    private String target;
    private String pressedOn;
    private long pressedAt;
    private boolean asked;

    void select(String size) {
        target = size;
        pressedOn = null;
    }

    /** The key to press now, or null. `current` is what the firmware said last. */
    ReceiverKey next(long now, String current) {
        if (target == null) return null;
        if (target.equals(current) || !ORDER.contains(current)) {
            target = null;
            return null;
        }
        if (current.equals(pressedOn)) {
            if (now - pressedAt >= GIVE_UP_MS) target = null;
            if (target == null || asked || now - pressedAt < ASK_MS) return null;
            asked = true;
            return ReceiverKey.STATUS; /* the answer to the key may have been lost */
        }
        pressedOn = current;
        pressedAt = now;
        asked = false;
        return ORDER.indexOf(target) > ORDER.indexOf(current) ? ReceiverKey.NEXT_SIZE : ReceiverKey.AUTOMATIC_SIZE;
    }
}

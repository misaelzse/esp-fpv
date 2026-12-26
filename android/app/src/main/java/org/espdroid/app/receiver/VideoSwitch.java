package org.espdroid.app.receiver;

/**
 * Decides when to press the two keys that control the video. Both are toggles, so pressing one too many times undoes it.
 * No key is pressed before the board is recognized: another board with the same USB numbers would obey it differently.
 */
final class VideoSwitch {
    static final long QUIET_MS = 1500;    /* the video has stopped, or never started */
    static final long RETRY_MS = 3000;
    static final int MAX_TRIES = 4;       /* without a signal no video arrives, however often it is asked for */

    private long lastRow = Long.MIN_VALUE / 2;
    private long lastPress = Long.MIN_VALUE / 2;
    private long lastSizePress = Long.MIN_VALUE / 2;
    private long recognizedAt = -1;
    private int tries;

    void row(long now) {
        lastRow = now;
        tries = 0;
    }

    /** True if the board never answered the key: its firmware cannot send video over USB. */
    boolean ignored(ReceiverText.Video reported) {
        return tries >= MAX_TRIES && reported == null;
    }

    /** The key to press now, or null. */
    ReceiverKey next(long now, boolean recognized, ReceiverText.Video reported, boolean fourBits) {
        boolean arriving = now - lastRow < QUIET_MS;
        if (arriving) {
            if (fourBits || now - lastSizePress < RETRY_MS) return null;
            lastSizePress = now;
            return ReceiverKey.PIXEL_SIZE;
        }
        if (!recognized) return null;
        if (recognizedAt < 0) recognizedAt = now;
        if (reported == ReceiverText.Video.ON || now - recognizedAt < QUIET_MS) return null;
        if (now - lastPress < RETRY_MS || tries >= MAX_TRIES) return null;
        lastPress = now;
        tries++;
        return ReceiverKey.VIDEO;
    }
}

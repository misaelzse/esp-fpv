package org.espdroid.app.receiver;

/** What the screen shows about the receiver. The target is the channel it is going to, or null. */
public record ReceiverState(Phase phase, String channel, int mhz, Channel target, float picturesPerSecond) {
    public enum Phase {
        /** Waiting for a line that identifies the firmware. */
        IDENTIFYING,
        /** The board has been silent, or speaks another language, for too long. */
        UNKNOWN_BOARD,
        SCANNING,
        /** The receiver works, but its firmware does not know the key for video over USB. */
        NO_USB_VIDEO,
        /** The receiver works, but no video arrives. */
        NO_VIDEO,
        SHOWING
    }
}

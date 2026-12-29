package org.espdroid.app.receiver;

import java.util.List;

/**
 * What the screen shows about the receiver. The target is the channel it is going to, or null. The signal goes from 0
 * to 100, or is negative while unknown. The drones are those of the last scan, the strongest first. The size is fast,
 * normal or sharp, or an empty text if the firmware offers no choice.
 */
public record ReceiverState(Phase phase, String channel, int mhz, Channel target, int signal, List<FoundDrone> found,
        float picturesPerSecond, String size) {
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

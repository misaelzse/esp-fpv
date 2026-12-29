package org.espdroid.app.receiver;

/** The firmware obeys single letters. These are the ones this app sends. */
public enum ReceiverKey {
    VIDEO('V'),
    PIXEL_SIZE('B'),
    NEXT_CHANNEL('c'),
    NEXT_BAND('b'),
    SCAN('s'),
    STATUS('T'),
    SIGNAL_REPORTS('R'),
    NEXT_SIZE('P'),
    AUTOMATIC_SIZE('p');

    public final byte letter;

    ReceiverKey(char letter) {
        this.letter = (byte) letter;
    }
}

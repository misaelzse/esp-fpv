package org.espdroid.app.stream;

/** CRC-16/CCITT-FALSE: polynomial 0x1021, initial value 0xFFFF. Four bytes in one step. */
final class Crc16 {
    /** At 256 * k + n: the remainder of byte n followed by k zero bytes. */
    private static final int[] TABLE = new int[1024];

    static {
        for (int value = 0; value < 256; value++) {
            int crc = value << 8;
            for (int bit = 0; bit < 8; bit++) crc = (crc & 0x8000) != 0 ? crc << 1 ^ 0x1021 : crc << 1;
            TABLE[value] = crc & 0xffff;
        }
        for (int at = 256; at < TABLE.length; at++) {
            int shorter = TABLE[at - 256];
            TABLE[at] = (shorter << 8 ^ TABLE[shorter >> 8]) & 0xffff;
        }
    }

    private Crc16() {}

    static int of(byte[] data, int from, int to) {
        int crc = 0xffff;
        int at = from;
        for (; at + 4 <= to; at += 4) {
            crc = TABLE[768 + (crc >> 8 ^ data[at] & 0xff)] ^ TABLE[512 + ((crc ^ data[at + 1]) & 0xff)]
                    ^ TABLE[256 + (data[at + 2] & 0xff)] ^ TABLE[data[at + 3] & 0xff];
        }
        for (; at < to; at++) crc = (crc << 8 ^ TABLE[crc >> 8 ^ data[at] & 0xff]) & 0xffff;
        return crc;
    }
}

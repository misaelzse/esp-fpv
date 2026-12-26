package org.espdroid.app.stream;

/** CRC-16/CCITT-FALSE: polynomial 0x1021, initial value 0xFFFF. */
final class Crc16 {
    private static final int[] TABLE = new int[256];

    static {
        for (int value = 0; value < 256; value++) {
            int crc = value << 8;
            for (int bit = 0; bit < 8; bit++) crc = (crc & 0x8000) != 0 ? crc << 1 ^ 0x1021 : crc << 1;
            TABLE[value] = crc & 0xffff;
        }
    }

    private Crc16() {}

    static int of(byte[] data, int from, int to) {
        int crc = 0xffff;
        for (int at = from; at < to; at++) crc = (crc << 8 ^ TABLE[crc >> 8 ^ data[at] & 0xff]) & 0xffff;
        return crc;
    }
}

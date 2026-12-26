package org.espdroid.app.stream;

/**
 * The packet that carries one row, little endian: C5 56, flags, picture number, row, width, height, pixels, CRC.
 * The firmware side is vstream.h of https://github.com/Ad4mk0/c5vrx-groundstation.
 */
public final class RowPacket {
    static final byte MAGIC_0 = (byte) 0xc5;
    static final byte MAGIC_1 = 0x56;
    static final int HEADER = 10;
    static final int CHECKSUM = 2;
    static final int MAX_WIDTH = 1024;
    static final int MAX_HEIGHT = 625;
    private static final int FOUR_BITS = 1;
    private static final int PAL = 2;

    private RowPacket() {}

    /** The size of the packet whose header starts at `at`, or 0 if it is not a valid header. */
    static int size(byte[] data, int at) {
        int row = word(data, at + 4);
        int width = word(data, at + 6);
        int height = word(data, at + 8);
        if (width == 0 || width > MAX_WIDTH || height == 0 || height > MAX_HEIGHT || row >= height) return 0;
        return HEADER + pixelBytes(width, data[at + 2]) + CHECKSUM;
    }

    /** The row in a complete packet, or null if its checksum is wrong. */
    static VideoRow parse(byte[] data, int at, int size) {
        int end = at + size - CHECKSUM;
        if (Crc16.of(data, at + 2, end) != word(data, end)) return null;
        int flags = data[at + 2];
        int width = word(data, at + 6);
        boolean fourBits = (flags & FOUR_BITS) != 0;
        byte[] gray = new byte[width];
        if (fourBits) {
            for (int x = 0; x < width / 2 * 2; x++) {
                int pair = data[at + HEADER + x / 2] & 0xff;
                gray[x] = (byte) ((x % 2 == 0 ? pair >> 4 : pair & 15) * 17);
            }
        } else {
            System.arraycopy(data, at + HEADER, gray, 0, width);
        }
        return new VideoRow(data[at + 3] & 0xff, word(data, at + 4), width, word(data, at + 8),
                (flags & PAL) != 0, fourBits, gray);
    }

    public static byte[] build(VideoRow row) {
        int flags = (row.fourBits() ? FOUR_BITS : 0) | (row.pal() ? PAL : 0);
        int pixels = pixelBytes(row.width(), flags);
        byte[] packet = new byte[HEADER + pixels + CHECKSUM];
        packet[0] = MAGIC_0;
        packet[1] = MAGIC_1;
        packet[2] = (byte) flags;
        packet[3] = (byte) row.picture();
        putWord(packet, 4, row.index());
        putWord(packet, 6, row.width());
        putWord(packet, 8, row.height());
        if (row.fourBits()) {
            for (int x = 0; x < pixels; x++) {
                packet[HEADER + x] = (byte) (fourBits(row.gray()[2 * x]) << 4 | fourBits(row.gray()[2 * x + 1]));
            }
        } else {
            System.arraycopy(row.gray(), 0, packet, HEADER, pixels);
        }
        putWord(packet, HEADER + pixels, Crc16.of(packet, 2, HEADER + pixels));
        return packet;
    }

    private static int fourBits(byte gray) {
        return ((gray & 0xff) + 8) / 17;
    }

    private static int pixelBytes(int width, int flags) {
        return (flags & FOUR_BITS) != 0 ? width / 2 : width;
    }

    private static int word(byte[] data, int at) {
        return data[at] & 0xff | (data[at + 1] & 0xff) << 8;
    }

    private static void putWord(byte[] data, int at, int value) {
        data[at] = (byte) value;
        data[at + 1] = (byte) (value >> 8);
    }
}

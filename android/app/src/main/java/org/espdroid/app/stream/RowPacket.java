package org.espdroid.app.stream;

import java.util.Arrays;
import org.espdroid.app.image.ColorPlane;

/**
 * The packet that carries one row, little endian: C5 56, flags, picture number, row, width, height, pixels, CRC.
 * A packet with the color of the row before it has the same header and 40 bytes in the place of the pixels.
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
    private static final int COLOR = 4;
    /** On the rows of the lower half of an interlaced picture. Both halves are shown in the same rows. */
    private static final int LOWER_HALF = 8;

    private RowPacket() {}

    /** The size of the packet whose header starts at `at`, or 0 if it is not a valid header. */
    static int size(byte[] data, int at) {
        int row = word(data, at + 4);
        int width = word(data, at + 6);
        int height = word(data, at + 8);
        if ((data[at + 2] & ~(FOUR_BITS | PAL | COLOR | LOWER_HALF)) != 0) return 0;
        if (width == 0 || width > MAX_WIDTH || height == 0 || height > MAX_HEIGHT || row >= height) return 0;
        if (color(data, at)) {
            return (data[at + 2] & FOUR_BITS) != 0 && width % (2 * ColorPlane.CELLS) == 0 ? HEADER + ColorPlane.CELLS + CHECKSUM : 0;
        }
        return HEADER + pixelBytes(width, data[at + 2]) + CHECKSUM;
    }

    static boolean color(byte[] data, int at) {
        return (data[at + 2] & COLOR) != 0;
    }

    static boolean intact(byte[] data, int at, int size) {
        int end = at + size - CHECKSUM;
        return Crc16.of(data, at + 2, end) == word(data, end);
    }

    /** The color in a complete and intact packet. */
    static ColorRow parseColor(byte[] data, int at) {
        return new ColorRow(data[at + 3] & 0xff, word(data, at + 4), word(data, at + 6), word(data, at + 8),
                Arrays.copyOfRange(data, at + HEADER, at + HEADER + ColorPlane.CELLS));
    }

    /** The row in a complete and intact packet. */
    static VideoRow parse(byte[] data, int at) {
        int flags = data[at + 2];
        int width = word(data, at + 6);
        boolean fourBits = (flags & FOUR_BITS) != 0;
        byte[] gray = new byte[width];
        if (fourBits) {
            for (int x = 0, from = at + HEADER; x + 1 < width; x += 2, from++) {
                int pair = data[from];
                gray[x] = (byte) ((pair >> 4 & 15) * 17);
                gray[x + 1] = (byte) ((pair & 15) * 17);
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

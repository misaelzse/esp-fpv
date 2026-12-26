package org.espdroid.app.share;

import java.nio.charset.StandardCharsets;

/**
 * A QR code for a short web address: version 3, level L, up to 53 characters. The standard is ISO/IEC 18004. One fixed
 * size is enough here and avoids its tables for the other 39.
 */
public final class QrCode {
    public static final int SIZE = 29;
    static final int MOST_CHARACTERS = 53;
    private static final int DATA = 55;
    private static final int CORRECTION = 15;
    private static final int ALIGNMENT = 22;
    private static final int BYTE_MODE = 4;
    private static final int LEVEL_L = 1;
    private static final int MASK = 0;             /* (row + column) even. Any of the eight is valid */

    private final boolean[][] dark = new boolean[SIZE][SIZE];
    private final boolean[][] fixed = new boolean[SIZE][SIZE];

    public QrCode(String text) {
        byte[] bytes = text.getBytes(StandardCharsets.ISO_8859_1);
        if (bytes.length > MOST_CHARACTERS) throw new IllegalArgumentException("the address is too long");
        drawPatterns();
        drawFormat();
        drawData(withCorrection(encode(bytes)));
    }

    /** True for a dark square. The code needs a light margin of four squares around it. */
    public boolean dark(int row, int column) {
        return dark[row][column];
    }

    private static byte[] encode(byte[] text) {
        byte[] data = new byte[DATA];
        int bit = put(data, 0, BYTE_MODE, 4);
        bit = put(data, bit, text.length, 8);
        for (byte value : text) bit = put(data, bit, value & 0xff, 8);
        bit = Math.min(bit + 4, DATA * 8);          /* four zeros end the text */
        boolean first = true;
        for (int at = (bit + 7) / 8; at < DATA; at++, first = !first) data[at] = (byte) (first ? 0xec : 0x11);
        return data;
    }

    private static int put(byte[] data, int bit, int value, int bits) {
        for (int i = bits - 1; i >= 0; i--, bit++) if ((value >> i & 1) != 0) data[bit / 8] |= (byte) (0x80 >> bit % 8);
        return bit;
    }

    /** Appends the Reed-Solomon remainder of the data. */
    private static byte[] withCorrection(byte[] data) {
        int[] divisor = new int[CORRECTION];        /* without its first coefficient, which is 1 */
        divisor[CORRECTION - 1] = 1;
        for (int i = 0, root = 1; i < CORRECTION; i++, root = multiply(root, 2)) {
            for (int j = 0; j < CORRECTION; j++) {
                divisor[j] = multiply(divisor[j], root) ^ (j + 1 < CORRECTION ? divisor[j + 1] : 0);
            }
        }
        int[] remainder = new int[CORRECTION];
        for (byte value : data) {
            int factor = value & 0xff ^ remainder[0];
            System.arraycopy(remainder, 1, remainder, 0, CORRECTION - 1);
            remainder[CORRECTION - 1] = 0;
            for (int j = 0; j < CORRECTION; j++) remainder[j] ^= multiply(divisor[j], factor);
        }
        byte[] all = java.util.Arrays.copyOf(data, DATA + CORRECTION);
        for (int j = 0; j < CORRECTION; j++) all[DATA + j] = (byte) remainder[j];
        return all;
    }

    /** In the field of 256 elements of the standard, with the polynomial 0x11D. */
    private static int multiply(int a, int b) {
        int product = 0;
        for (int i = 7; i >= 0; i--) product = product << 1 ^ (product >> 7) * 0x11d ^ (b >> i & 1) * a;
        return product;
    }

    private void set(int row, int column, boolean value) {
        dark[row][column] = value;
        fixed[row][column] = true;
    }

    private void drawPatterns() {
        for (int i = 0; i < SIZE; i++) {
            set(6, i, i % 2 == 0);
            set(i, 6, i % 2 == 0);
        }
        drawFinder(3, 3);
        drawFinder(3, SIZE - 4);
        drawFinder(SIZE - 4, 3);
        for (int row = -2; row <= 2; row++) {
            for (int column = -2; column <= 2; column++) {
                set(ALIGNMENT + row, ALIGNMENT + column, Math.max(Math.abs(row), Math.abs(column)) != 1);
            }
        }
    }

    private void drawFinder(int centerRow, int centerColumn) {
        for (int row = -4; row <= 4; row++) {
            for (int column = -4; column <= 4; column++) {
                int y = centerRow + row;
                int x = centerColumn + column;
                int ring = Math.max(Math.abs(row), Math.abs(column));
                if (y >= 0 && y < SIZE && x >= 0 && x < SIZE) set(y, x, ring != 2 && ring != 4);
            }
        }
    }

    /** Two copies of the level and the mask, with their own error correction. */
    private void drawFormat() {
        int data = LEVEL_L << 3 | MASK;
        int remainder = data;
        for (int i = 0; i < 10; i++) remainder = remainder << 1 ^ (remainder >> 9) * 0x537;
        int bits = (data << 10 | remainder) ^ 0x5412;
        for (int i = 0; i < 15; i++) {
            boolean value = (bits >> i & 1) != 0;
            if (i < 6) set(i, 8, value);
            else if (i < 8) set(i + 1, 8, value);
            else if (i == 8) set(8, 7, value);
            else set(8, 14 - i, value);
            if (i < 8) set(8, SIZE - 1 - i, value);
            else set(SIZE - 15 + i, 8, value);
        }
        set(SIZE - 8, 8, true);
    }

    /** In columns two squares wide, from the right, going up and down in turns. */
    private void drawData(byte[] all) {
        int bit = 0;
        for (int right = SIZE - 1; right >= 1; right -= 2) {
            if (right == 6) right = 5;
            boolean up = (right + 1 & 2) == 0;
            for (int step = 0; step < SIZE; step++) {
                int row = up ? SIZE - 1 - step : step;
                for (int column = right; column > right - 2; column--) {
                    if (fixed[row][column]) continue;
                    boolean value = bit < all.length * 8 && (all[bit / 8] >> 7 - bit % 8 & 1) != 0;
                    dark[row][column] = value ^ (row + column) % 2 == 0;
                    bit++;
                }
            }
        }
    }
}

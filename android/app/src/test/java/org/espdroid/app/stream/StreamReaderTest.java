package org.espdroid.app.stream;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import org.junit.Test;

public final class StreamReaderTest {
    /* Built in Python with struct and binascii.crc_hqx from the description of the packet, without this code. */
    private static final byte[] FOUR_BIT_PAL = hex("c55603070200040020010f81b3f9");
    private static final byte[] EIGHT_BIT_NTSC = hex("c556000901000400f000001180ff917e");

    private final List<VideoRow> rows = new ArrayList<>();
    private final List<String> lines = new ArrayList<>();
    private final StreamReader reader = new StreamReader(new StreamReader.Output() {
        @Override public void row(VideoRow row) {
            rows.add(row);
        }

        @Override public void line(String text) {
            lines.add(text);
        }
    });

    private static byte[] hex(String text) {
        return HexFormat.of().parseHex(text);
    }

    private static byte[] ascii(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }

    private static byte[] join(byte[]... parts) {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        for (byte[] part : parts) all.writeBytes(part);
        return all.toByteArray();
    }

    private void push(byte[] data) {
        reader.push(data, data.length);
    }

    @Test public void checksumMatchesItsPublishedExample() {
        assertEquals(0x29b1, Crc16.of(ascii("123456789"), 0, 9));
    }

    @Test public void readsFourBitRow() {
        push(FOUR_BIT_PAL);
        VideoRow row = rows.get(0);
        assertEquals(7, row.picture());
        assertEquals(2, row.index());
        assertEquals(4, row.width());
        assertEquals(288, row.height());
        assertTrue(row.pal() && row.fourBits());
        assertArrayEquals(new byte[] {0, (byte) 255, (byte) 136, 17}, row.gray());
    }

    @Test public void readsEightBitRow() {
        push(EIGHT_BIT_NTSC);
        VideoRow row = rows.get(0);
        assertEquals(240, row.height());
        assertFalse(row.pal() || row.fourBits());
        assertArrayEquals(new byte[] {0, 17, (byte) 128, (byte) 255}, row.gray());
    }

    @Test public void buildsTheSamePacketsThatItReads() {
        push(join(FOUR_BIT_PAL, EIGHT_BIT_NTSC));
        assertArrayEquals(FOUR_BIT_PAL, RowPacket.build(rows.get(0)));
        assertArrayEquals(EIGHT_BIT_NTSC, RowPacket.build(rows.get(1)));
    }

    @Test public void separatesTextFromRowsHoweverTheBytesArrive() {
        byte[] all = join(ascii("HB t_s=5 stage=live\r\n"), FOUR_BIT_PAL, EIGHT_BIT_NTSC,
                ascii("[CHANNEL] R4 5769 MHz\r\n"), FOUR_BIT_PAL);
        for (int size = 1; size <= all.length; size++) {
            rows.clear();
            lines.clear();
            for (int at = 0; at < all.length; at += size) {
                byte[] part = java.util.Arrays.copyOfRange(all, at, Math.min(all.length, at + size));
                push(part);
            }
            assertEquals("pieces of " + size, 3, rows.size());
            assertEquals(List.of("HB t_s=5 stage=live", "[CHANNEL] R4 5769 MHz"), lines);
        }
        assertEquals(0, reader.damaged());
    }

    @Test public void findsThePacketThatFollowsADamagedOrCutOne() {
        byte[] damaged = EIGHT_BIT_NTSC.clone();
        damaged[11] ^= 1;
        byte[] cut = java.util.Arrays.copyOf(EIGHT_BIT_NTSC, 12);
        push(join(damaged, FOUR_BIT_PAL, cut, FOUR_BIT_PAL));
        assertEquals(2, rows.size());
        assertEquals(2, reader.damaged());
    }

    @Test public void ignoresHeadersWithImpossibleSizes() {
        push(join(hex("c55600000000ffff2001"), hex("c55600002001400120 01".replace(" ", "")), FOUR_BIT_PAL));
        assertEquals(1, rows.size());
        assertEquals(0, reader.damaged());
    }

    @Test public void survivesALongLineWithoutEnd() {
        byte[] noise = new byte[10_000];
        java.util.Arrays.fill(noise, (byte) 'x');
        push(noise);
        push(join(ascii("\n"), FOUR_BIT_PAL));
        assertEquals(1024, lines.get(0).length());
        assertEquals(1, rows.size());
    }
}

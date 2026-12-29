package org.espdroid.app.stream;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.espdroid.app.image.Look;
import org.espdroid.app.image.Palette;
import org.junit.Test;

/** Rows with a color packet after some of them, 160 pixels wide where a test does not say otherwise. */
public final class ColorPacketTest {
    private final Picture picture = new Picture();
    private final List<String> lines = new ArrayList<>();
    private int rows;
    private int colors;
    private final StreamReader reader = new StreamReader(new StreamReader.Output() {
        @Override public void row(VideoRow row) {
            rows++;
            picture.put(row);
        }

        @Override public void color(ColorRow row) {
            colors++;
            picture.putColor(row);
        }

        @Override public void line(String text) {
            lines.add(text);
        }
    });

    private static byte[] packet(int flags, int number, int row, int value) {
        return packet(flags, number, row, value, 160, (flags & 2) != 0 ? 288 : 240);
    }

    private static byte[] packet(int flags, int number, int row, int value, int width, int height) {
        byte[] packet = new byte[12 + ((flags & 4) != 0 ? 40 : width / 2)];
        Arrays.fill(packet, 10, packet.length - 2, (byte) value);
        byte[] header = {(byte) 0xc5, 0x56, (byte) flags, (byte) number, (byte) row, 0, (byte) width, (byte) (width >> 8),
                (byte) height, (byte) (height >> 8)};
        System.arraycopy(header, 0, packet, 0, header.length);
        int crc = Crc16.of(packet, 2, packet.length - 2);
        packet[packet.length - 2] = (byte) crc;
        packet[packet.length - 1] = (byte) (crc >> 8);
        return packet;
    }

    private void push(byte[]... parts) {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        for (byte[] part : parts) all.writeBytes(part);
        reader.push(all.toByteArray(), all.size());
    }

    private Picture.Snapshot snapshot() {
        return new Picture.Reader(picture).takeIfChanged();
    }

    @Test public void colorReachesThePictureInBothStandards() {
        for (int pal : new int[] {0, 2}) {
            push(packet(1 | pal, 3, 7, 0x88), packet(5 | pal, 3, 7, 0x8f),
                    "STATUS channel=R3\n".getBytes(StandardCharsets.US_ASCII));
            Picture.Snapshot seen = snapshot();
            assertNotNull(seen.tint());
            int[] argb = new int[160 * seen.height()];
            Arrays.fill(argb, 0xff888888);
            byte[] grays = new byte[argb.length];
            Arrays.fill(grays, (byte) 0x88);
            seen.tint().apply(grays, argb);
            assertEquals(0xffff3888, argb[7 * 160 + 80]);
            assertEquals("the row below borrows it", 0xffff3888, argb[11 * 160]);
            assertEquals("five rows away is too far", 0xff888888, argb[12 * 160]);
        }
        assertEquals(List.of("STATUS channel=R3", "STATUS channel=R3"), lines);
        assertEquals(0, reader.damaged());
    }

    @Test public void everySizeHasColorAndBothHalvesShareTheRows() {
        for (int width : new int[] {160, 240, 320}) {
            for (int half : new int[] {0, 8}) {
                picture.clear();
                push(packet(1 | half, 3, 8, 0x88, width, 240), packet(5 | half, 3, 8, 0x8f, width, 240));
                Picture.Snapshot seen = snapshot();
                assertEquals(width, seen.width());
                assertEquals(240, seen.height());
                assertEquals((byte) 0x88, seen.gray()[9 * width - 1]);
                assertNotNull(width + " with " + half, seen.tint());
            }
        }
        assertEquals(0, reader.damaged());
    }

    @Test public void colorAloneIsNoPicture() {
        push(packet(5, 0, 4, 0x6f));
        assertEquals(1, colors);
        assertEquals(0, rows);
        assertNull(picture.look().tinted() ? snapshot().tint() : null);
    }

    @Test public void colorOfAnotherRowOrPictureIsIgnored() {
        push(packet(1, 0, 4, 0), packet(5, 0, 5, 0x6f), packet(1, 0, 4, 0), packet(5, 1, 4, 0x6f), packet(1, 0, 4, 0), packet(7, 0, 4, 0x6f));
        assertNull(snapshot().tint());
    }

    @Test public void colorExpiresAndCanBeSwitchedOff() {
        push(packet(1, 0, 4, 0), packet(5, 0, 4, 0x6f));
        picture.setLook(new Look(Palette.GRAY, false, false, false));
        assertNull(snapshot().tint());
        picture.setLook(new Look(Palette.NIGHT, false, false, true));
        assertNull(snapshot().tint());
        picture.setLook(new Look(Palette.GRAY, false, false, true));
        assertNotNull(snapshot().tint());
        for (int i = 0; i < 12 * 240; i++) push(packet(1, 1, i % 240, 0));
        assertNull(snapshot().tint());
    }

    @Test public void anotherChannelStartsWithoutColor() {
        push(packet(1, 0, 4, 0), packet(5, 0, 4, 0x6f));
        picture.forgetColor();
        assertNull(snapshot().tint());
        push(packet(5, 0, 4, 0x6f));
        assertNull("color without its row", snapshot().tint());
        push(packet(1, 0, 8, 0), packet(5, 0, 8, 0x6f));
        assertNotNull(snapshot().tint());
    }

    @Test public void theEndOfACutPacketDoesNotSpoilTheNextLine() {
        byte[] whole = packet(1, 0, 4, 'x');
        whole[40] = 0;
        push(Arrays.copyOfRange(whole, 30, whole.length), packet(1, 0, 5, 0), "STATUS channel=R3\n".getBytes(StandardCharsets.US_ASCII));
        assertEquals(List.of("STATUS channel=R3"), lines);
    }

    @Test public void unknownFlagsAreNoPackets() {
        push(packet(4, 0, 4, 0x20), packet(1, 0, 9, 0));
        push(packet(17, 0, 4, 0x20), packet(1, 0, 9, 0));
        assertEquals(2, rows);
        assertEquals(0, colors);
        assertEquals(0, reader.damaged());
    }

    @Test public void aDamagedRowDoesNotSpoilTheNextLine() {
        byte[] damaged = packet(1, 0, 4, 'x');
        damaged[20] ^= 1;
        push(damaged, packet(1, 0, 5, 0), "USBVIDEO on\n".getBytes(StandardCharsets.US_ASCII));
        assertEquals(1, reader.damaged());
        assertArrayEquals(new String[] {"USBVIDEO on"}, lines.toArray());
    }
}

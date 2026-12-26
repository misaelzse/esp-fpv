package org.espdroid.app.stream;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.espdroid.app.image.Look;
import org.espdroid.app.image.Palette;
import org.junit.Test;

public final class PictureTest {
    private static VideoRow row(int index, int height, int... gray) {
        byte[] pixels = new byte[gray.length];
        for (int x = 0; x < gray.length; x++) pixels[x] = (byte) gray[x];
        return new VideoRow(0, index, gray.length, height, false, false, pixels);
    }

    @Test public void placesRowsInAnyOrder() {
        Picture picture = new Picture();
        picture.put(row(1, 2, 255, 128));
        picture.put(row(0, 2, 0, 1));
        Picture.Reader reader = new Picture.Reader(picture);
        Picture.Snapshot snapshot = reader.takeIfChanged();
        assertEquals(2, snapshot.width());
        assertEquals(2, snapshot.height());
        assertArrayEquals(new byte[] {0, 1, (byte) 255, (byte) 128}, snapshot.gray());
        assertNull(reader.takeIfChanged());
        assertEquals(2, new Picture.Reader(picture).takeIfChanged().width());
    }

    @Test public void startsAgainWhenTheStandardChanges() {
        Picture picture = new Picture();
        picture.put(row(0, 2, 9, 9));
        picture.put(row(2, 3, 7, 7));
        Picture.Reader reader = new Picture.Reader(picture);
        Picture.Snapshot snapshot = reader.takeIfChanged();
        assertEquals(3, snapshot.height());
        assertEquals(0, snapshot.gray()[0]);
        picture.clear();
        assertTrue(reader.takeIfChanged().empty());
    }

    @Test public void removesNoiseButFollowsMovement() {
        Picture picture = new Picture();
        for (int gray : new int[] {100, 116, 100, 116, 100, 116}) picture.put(row(0, 1, gray, gray));
        int steady = new Picture.Reader(picture).takeIfChanged().gray()[0] & 0xff;
        assertTrue("got " + steady, steady > 103 && steady < 113);
        picture.put(row(0, 1, 200, steady));
        assertEquals(200, new Picture.Reader(picture).takeIfChanged().gray()[0] & 0xff);
        picture.setLook(new Look(Palette.GRAY, false, false));
        picture.put(row(0, 1, 116, 116));
        assertEquals(116, new Picture.Reader(picture).takeIfChanged().gray()[1] & 0xff);
    }

    @Test public void countsPicturesFromTheirRows() {
        PictureRate rate = new PictureRate();
        assertEquals(0, rate.at(1000), 0);
        for (int i = 0; i < 30; i++) rate.add(row(i % 3, 3, 0));
        assertEquals(0, rate.at(2999), 0);
        assertEquals(5, rate.at(3000), .001);
        assertEquals(0, rate.at(5000), 0);
    }
}

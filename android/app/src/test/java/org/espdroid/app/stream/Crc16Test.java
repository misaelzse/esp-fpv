package org.espdroid.app.stream;

import static org.junit.Assert.assertEquals;

import java.nio.charset.StandardCharsets;
import java.util.Random;
import org.junit.Test;

public final class Crc16Test {
    private static int bitByBit(byte[] data, int from, int to) {
        int crc = 0xffff;
        for (int at = from; at < to; at++) {
            crc ^= (data[at] & 0xff) << 8;
            for (int bit = 0; bit < 8; bit++) crc = (crc << 1 ^ ((crc & 0x8000) != 0 ? 0x1021 : 0)) & 0xffff;
        }
        return crc;
    }

    @Test public void followsItsDefinitionForEveryLengthAndStart() {
        assertEquals(0x29b1, Crc16.of("123456789".getBytes(StandardCharsets.US_ASCII), 0, 9));
        byte[] data = new byte[200];
        new Random(5).nextBytes(data);
        for (int from = 0; from < 5; from++) {
            for (int to = from; to <= data.length; to++) assertEquals(bitByBit(data, from, to), Crc16.of(data, from, to));
        }
    }
}

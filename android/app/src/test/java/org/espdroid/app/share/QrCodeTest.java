package org.espdroid.app.share;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.decoder.Decoder;
import org.junit.Test;

/** Reads the codes back with ZXing, which is independent of the code under test. */
public final class QrCodeTest {
    private static String read(QrCode code) throws Exception {
        BitMatrix matrix = new BitMatrix(QrCode.SIZE);
        for (int row = 0; row < QrCode.SIZE; row++) {
            for (int column = 0; column < QrCode.SIZE; column++) if (code.dark(row, column)) matrix.set(column, row);
        }
        return new Decoder().decode(matrix).getText();
    }

    @Test public void readersUnderstandIt() throws Exception {
        for (String text : new String[] {"http://192.168.1.5:8080/k7m2pq/", "http://192.0.2.123:65535/zzzzzz/", "a",
                "x".repeat(QrCode.MOST_CHARACTERS)}) {
            assertEquals(text, read(new QrCode(text)));
        }
    }

    @Test public void refusesWhatDoesNotFit() {
        assertThrows(IllegalArgumentException.class, () -> new QrCode("x".repeat(QrCode.MOST_CHARACTERS + 1)));
    }
}

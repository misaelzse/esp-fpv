package org.espdroid.app.capture;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.os.Environment;
import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.espdroid.app.stream.Picture;
import org.espdroid.app.stream.VideoRow;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowLooper;

/** Only photos: the computer that runs the tests has no video encoder of Android. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 28)
public final class PictureCaptureTest {
    private final Picture picture = new Picture();
    private final List<PictureCapture.Result> results = new ArrayList<>();
    private final PictureCapture capture = new PictureCapture(RuntimeEnvironment.getApplication(), picture, results::add);

    private PictureCapture.Result photo() throws InterruptedException {
        results.clear();
        capture.takePhoto();
        for (int i = 0; i < 1000 && results.isEmpty(); i++) {
            Thread.sleep(10);
            ShadowLooper.idleMainLooper();
        }
        return results.get(0);
    }

    private static File[] files() {
        return RuntimeEnvironment.getApplication().getExternalFilesDir(Environment.DIRECTORY_PICTURES).listFiles();
    }

    @Test public void savesAPhotoInTheShapeOfTheScreen() throws Exception {
        byte[] gray = new byte[320];
        Arrays.fill(gray, (byte) 200);
        for (int row = 0; row < 288; row++) picture.put(new VideoRow(0, row, 320, 288, true, false, gray));
        assertEquals(PictureCapture.Result.PHOTO_SAVED, photo());
        assertEquals(1, files().length);
        assertTrue(files()[0].getName().endsWith(".png"));
        Bitmap photo = BitmapFactory.decodeFile(files()[0].getPath());
        assertEquals(640, photo.getWidth());
        assertEquals(480, photo.getHeight());
        assertEquals(Color.rgb(200, 200, 200), photo.getPixel(320, 240));
    }

    @Test public void savesNothingWithoutAPicture() throws Exception {
        assertEquals(PictureCapture.Result.NO_PICTURE, photo());
        assertEquals(0, files().length);
    }
}

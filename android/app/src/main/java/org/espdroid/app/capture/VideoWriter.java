package org.espdroid.app.capture;

import android.graphics.Canvas;
import android.graphics.RectF;
import android.media.MediaCodec;
import android.media.MediaCodecInfo.CodecCapabilities;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.view.Surface;
import java.io.Closeable;
import java.io.FileDescriptor;
import java.io.IOException;

/** Writes frames into an MP4 file with H.264 video. Each frame lasts until the next one arrives. One thread uses it. */
final class VideoWriter implements Closeable {
    static final int WIDTH = 640;
    static final int HEIGHT = 480;
    private static final int BITS_PER_SECOND = 2_000_000;
    private static final int FRAMES_PER_SECOND = 30; /* only a hint for the encoder */
    private static final int SECONDS_PER_KEY_FRAME = 1;
    private static final long WAIT_US = 10_000;
    private static final int LAST_WAITS = 300;

    private final RectF place = new RectF(0, 0, WIDTH, HEIGHT);
    private final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
    private final MediaCodec encoder;
    private final Surface surface;
    private final MediaMuxer file;
    private int track = -1;

    VideoWriter(FileDescriptor target) throws IOException {
        file = new MediaMuxer(target, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
        MediaFormat format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, WIDTH, HEIGHT);
        format.setInteger(MediaFormat.KEY_COLOR_FORMAT, CodecCapabilities.COLOR_FormatSurface);
        format.setInteger(MediaFormat.KEY_BIT_RATE, BITS_PER_SECOND);
        format.setInteger(MediaFormat.KEY_FRAME_RATE, FRAMES_PER_SECOND);
        format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, SECONDS_PER_KEY_FRAME);
        encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        surface = encoder.createInputSurface();
        encoder.start();
    }

    void write(Frame frame) {
        Canvas canvas = surface.lockHardwareCanvas(); /* an encoder does not accept lockCanvas */
        try {
            frame.draw(canvas, place);
        } finally {
            surface.unlockCanvasAndPost(canvas);
        }
        store();
    }

    /** Moves what the encoder has ready to the file. Returns true after the last piece. */
    boolean store() {
        while (true) {
            int index = encoder.dequeueOutputBuffer(info, WAIT_US);
            if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                track = file.addTrack(encoder.getOutputFormat());
                file.start();
            } else if (index >= 0) {
                boolean settings = (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0; /* already in the format */
                if (!settings && info.size > 0) file.writeSampleData(track, encoder.getOutputBuffer(index), info);
                encoder.releaseOutputBuffer(index, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return true;
            } else {
                return false;
            }
        }
    }

    void finish() throws IOException {
        encoder.signalEndOfInputStream();
        for (int i = 0; i < LAST_WAITS; i++) {
            if (!store()) continue;
            if (track < 0) throw new IOException("nothing was recorded");
            file.stop();
            return;
        }
        throw new IOException("the encoder did not finish");
    }

    @Override public void close() {
        encoder.release();
        surface.release();
        file.release();
    }
}

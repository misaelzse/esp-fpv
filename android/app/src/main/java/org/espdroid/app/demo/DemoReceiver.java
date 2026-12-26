package org.espdroid.app.demo;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.function.LongConsumer;
import java.util.function.LongSupplier;
import org.espdroid.app.receiver.Channel;
import org.espdroid.app.receiver.Link;
import org.espdroid.app.stream.RowPacket;
import org.espdroid.app.stream.VideoRow;

/** Stands in for the board: the same packets, lines and keys, at the speed expected of the real port. */
public final class DemoReceiver implements Link {
    private static final int BYTES_PER_MS = 300;
    private static final int WIDTH = 320;
    private static final int HEIGHT = 240;
    private static final int ROW_STEP = 7; /* the firmware also sends the rows out of order */
    private static final long READ_WAIT_MS = 10;
    private static final long HEARTBEAT_MS = 5000;
    private static final long SCAN_MS = 2500;
    private static final long REPORT_MS = 1000;
    private static final double WALK_SECONDS = 24; /* to the drone and back */

    private final LongSupplier clock;
    private final LongConsumer pause;
    private final long started;
    private final ByteArrayOutputStream waiting = new ByteArrayOutputStream();
    private long sentUntil;
    private long nextHeartbeat;
    private long scanEnd = -1;
    private long nextReport = -1;
    private boolean video;
    private boolean fourBits;
    private Channel channel = Channel.named("R1");
    private int picture;
    private int rowsSent;

    /** The clock gives milliseconds, and `pause` waits for as many. */
    public DemoReceiver(LongSupplier clock, LongConsumer pause) {
        this.clock = clock;
        this.pause = pause;
        started = sentUntil = nextHeartbeat = clock.getAsLong();
    }

    @Override public int read(byte[] buffer) {
        pause.accept(READ_WAIT_MS);
        long now = clock.getAsLong();
        if (now >= nextHeartbeat) {
            nextHeartbeat = now + HEARTBEAT_MS;
            say("HB t_s=%d stage=live gain=70 menu=0 startup=0 busy=0", (now - started) / 1000);
        }
        if (scanEnd >= 0 && now >= scanEnd) {
            scanEnd = -1;
            /* Two drones, each heard on two channels, as the firmware reports them. */
            say("SCAN candidate R4 5769 MHz video=88 offset_khz=350 quality=81 NTSC");
            say("SCAN candidate R7 5880 MHz video=70 offset_khz=-600 quality=46 PAL");
            say("SCAN candidate B3 5771 MHz video=86 offset_khz=-1650 quality=80 NTSC");
            say("SCAN candidate F8 5880 MHz video=69 offset_khz=-600 quality=45 PAL");
            channel = Channel.named("R4");
            say("SCAN result=found channel=%s", channel.name());
            sayChannel();
        }
        if (nextReport >= 0 && now >= nextReport) {
            nextReport = now + REPORT_MS;
            double walk = Math.cos(2 * Math.PI * (now - started) / 1000 / WALK_SECONDS);
            say("FIELD_DIAG t=%d t_ms=%d sync_valid_pct=62 gain=%d max=83 p50=20", (now - started) / 1000,
                    now - started, Math.round(50 + 28 * walk));
        }
        int room = (int) Math.min(buffer.length, (now - sentUntil) * BYTES_PER_MS);
        sentUntil = now;
        while (video && scanEnd < 0 && waiting.size() < room) send(RowPacket.build(nextRow(now)));
        byte[] all = waiting.toByteArray();
        int count = Math.min(room, all.length);
        System.arraycopy(all, 0, buffer, 0, count);
        waiting.reset();
        waiting.write(all, count, all.length - count);
        return count;
    }

    private VideoRow nextRow(long now) {
        int index = rowsSent * ROW_STEP % HEIGHT;
        byte[] gray = new byte[WIDTH];
        for (int x = 0; x < WIDTH; x++) {
            gray[x] = DemoScene.gray((x + .5) / WIDTH, (index + .5) / HEIGHT, (now - started) / 1000.);
        }
        VideoRow row = new VideoRow(picture, index, WIDTH, HEIGHT, false, fourBits, gray);
        if (++rowsSent == HEIGHT) {
            rowsSent = 0;
            picture = picture + 1 & 0xff;
        }
        return row;
    }

    @Override public void write(byte[] keys) {
        for (byte key : keys) press((char) key);
    }

    private void press(char key) {
        switch (key) {
            case 'V' -> {
                video = !video;
                say(video ? "USBVIDEO on 320x288/240 %s" : "USBVIDEO off frames=0 packets=0 kB=0", depth());
            }
            case 'B' -> fourBits = !fourBits;
            case 'c' -> {
                channel = channel.nextInBand();
                sayChannel();
            }
            case 'b' -> {
                channel = channel.nextBand();
                sayChannel();
            }
            case 'R' -> {
                nextReport = nextReport < 0 ? clock.getAsLong() : -1;
                say("FIELD_DIAG stream=%d (one line per second; R toggles)", nextReport < 0 ? 0 : 1);
            }
            case 's' -> scanEnd = clock.getAsLong() + SCAN_MS;
            case 'T' -> {
                say("STATUS channel=%s freq=%d afc_locked=1", channel.name(), channel.mhz());
                say(video ? "USBVIDEO on std=NTSC depth=%s" : "USBVIDEO off depth=%s", depth());
            }
            default -> { /* the firmware ignores unknown letters too */ }
        }
    }

    private String depth() {
        return fourBits ? "4bit" : "8bit";
    }

    private void sayChannel() {
        say("[CHANNEL] %s %d MHz", channel.name(), channel.mhz());
    }

    private void say(String format, Object... values) {
        send((String.format(Locale.ROOT, format, values) + "\r\n").getBytes(StandardCharsets.US_ASCII));
    }

    private void send(byte[] bytes) {
        waiting.write(bytes, 0, bytes.length);
    }

    @Override public void close() {}
}

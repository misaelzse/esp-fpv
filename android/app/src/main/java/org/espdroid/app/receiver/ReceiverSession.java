package org.espdroid.app.receiver;

import java.io.IOException;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.LongSupplier;
import org.espdroid.app.stream.ColorRow;
import org.espdroid.app.stream.Picture;
import org.espdroid.app.stream.PictureRate;
import org.espdroid.app.stream.StreamReader;
import org.espdroid.app.stream.VideoRow;

/** Runs one connection with the receiver, from the first byte until it is stopped or the cable comes off. */
public final class ReceiverSession implements Runnable, StreamReader.Output {
    /** Called by the thread of the session. */
    public interface Listener {
        void changed(ReceiverState state);
        /** The last call. The error is null if the session was stopped. */
        void ended(IOException error);
    }

    /** The two sizes offered to a person, by the names that the firmware uses. */
    public static final String FAST = "fast";
    public static final String DETAIL = "normal";

    private static final int BUFFER = 4096;
    private static final long STEP_MS = 10; /* the board sends up to 2000 pieces per second */
    private static final long UNKNOWN_BOARD_MS = 12_000; /* the firmware speaks at least every 5 s */
    private static final long NO_VIDEO_MS = 1500;
    static final long SCAN_LIMIT_MS = 30_000; /* 48 channels with waits of 110 to 150 ms, plus the analysis of each */

    private final Link link;
    private final Picture picture;
    private final Listener listener;
    private final LongSupplier clock;
    private final StreamReader reader = new StreamReader(this);
    private final ReceiverText text = new ReceiverText();
    private final VideoSwitch video = new VideoSwitch();
    private final ChannelDial dial = new ChannelDial();
    private final SizeDial sizes = new SizeDial();
    private final SignalMeter signal = new SignalMeter();
    private final PictureRate rate = new PictureRate();
    private final Queue<ReceiverKey> keys = new ConcurrentLinkedQueue<>();
    private final AtomicReference<Channel> wanted = new AtomicReference<>();
    private final AtomicReference<String> wantedSize = new AtomicReference<>();
    private volatile boolean stopped;
    private long started;
    private long stepped = Long.MIN_VALUE / 2;
    private boolean heard;
    private long lastRow = -1;
    private long scanStarted;
    private boolean fourBits;
    private boolean askedStatus;
    private ReceiverState state;

    /** The clock gives milliseconds. */
    public ReceiverSession(Link link, Picture picture, Listener listener, LongSupplier clock) {
        this.link = link;
        this.picture = picture;
        this.listener = listener;
        this.clock = clock;
    }

    /** From any thread. Ignored until the board is recognized. */
    public void press(ReceiverKey key) {
        keys.add(key);
    }

    /** From any thread. Goes to this channel, unless a key is pressed before it arrives. */
    public void tune(Channel channel) {
        wanted.set(channel);
    }

    /** From any thread. FAST or DETAIL. Ignored by firmware without a choice of sizes. */
    public void resize(String size) {
        wantedSize.set(size);
    }

    /** From any thread. The session then turns the video off, closes the link and ends. */
    public void stop() {
        stopped = true;
    }

    @Override public void run() {
        IOException error = null;
        byte[] buffer = new byte[BUFFER];
        started = clock.getAsLong();
        try {
            while (!stopped) {
                int count = link.read(buffer);
                reader.push(buffer, count);
                long now = clock.getAsLong();
                if (count > 0 && !heard && now - stepped < STEP_MS) continue;
                heard = false;
                stepped = now;
                step(now);
            }
            if (showing(clock.getAsLong()) || text.video() == ReceiverText.Video.ON) send(ReceiverKey.VIDEO);
            if (signal.on()) send(ReceiverKey.SIGNAL_REPORTS);
        } catch (IOException e) {
            error = e;
        } finally {
            link.close();
            listener.ended(stopped ? null : error);
        }
    }

    private void step(long now) throws IOException {
        if (text.scanning() && now - scanStarted >= SCAN_LIMIT_MS) text.scanAbandoned();
        ReceiverKey automatic = video.next(now, recognized(), text.video(), fourBits);
        if (automatic != null) send(automatic);
        if (recognized() && !askedStatus) {
            askedStatus = true;
            send(ReceiverKey.STATUS);
        }
        ReceiverKey reports = recognized() ? signal.next(now) : null;
        if (reports != null) send(reports);
        for (ReceiverKey key; (key = keys.poll()) != null;) {
            if (!recognized()) continue;
            dial.select(null);
            send(key);
        }
        Channel selected = wanted.getAndSet(null);
        if (selected != null) dial.select(selected);
        if (recognized() && !text.scanning()) {
            ReceiverKey towards = dial.next(now, text.channel());
            if (towards != null) send(towards);
        }
        String size = wantedSize.getAndSet(null);
        if (size != null) sizes.select(size);
        ReceiverKey resizing = showing(now) && !text.scanning() ? sizes.next(now, text.sizeStep()) : null;
        if (resizing != null) send(resizing);
        ReceiverState current = new ReceiverState(phase(now), text.channel(), text.mhz(), dial.target(),
                signal.strength(now), text.found(), rate.at(now), text.size());
        if (!current.equals(state)) {
            state = current;
            listener.changed(current);
        }
    }

    private ReceiverState.Phase phase(long now) {
        if (text.scanning()) return ReceiverState.Phase.SCANNING; /* rows from before the scan may still arrive */
        if (showing(now)) return ReceiverState.Phase.SHOWING;
        if (!recognized()) {
            return now - started < UNKNOWN_BOARD_MS ? ReceiverState.Phase.IDENTIFYING : ReceiverState.Phase.UNKNOWN_BOARD;
        }
        return video.ignored(text.video()) ? ReceiverState.Phase.NO_USB_VIDEO : ReceiverState.Phase.NO_VIDEO;
    }

    private boolean recognized() {
        return lastRow >= 0 || text.recognized();
    }

    private boolean showing(long now) {
        return lastRow >= 0 && now - lastRow < NO_VIDEO_MS;
    }

    private void send(ReceiverKey key) throws IOException {
        link.write(new byte[] {key.letter});
        if (key == ReceiverKey.SCAN) {
            text.scanStarted();
            scanStarted = clock.getAsLong();
        }
    }

    @Override public void row(VideoRow row) {
        lastRow = clock.getAsLong();
        fourBits = row.fourBits();
        video.row(lastRow);
        rate.add(row);
        picture.put(row);
    }

    @Override public void color(ColorRow row) {
        picture.putColor(row);
    }

    @Override public void line(String line) {
        heard = true;
        String before = text.channel();
        text.line(line);
        if (!text.channel().equals(before)) picture.forgetColor();
        signal.line(line, clock.getAsLong());
    }
}

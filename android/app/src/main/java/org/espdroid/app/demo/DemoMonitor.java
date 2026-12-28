package org.espdroid.app.demo;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.function.LongConsumer;
import android.os.SystemClock;
import org.espdroid.app.receiver.Link;

/** A clearly labelled stationary demo with sparse flight data. It owns no devices. */
public final class DemoMonitor implements Link {
    private String pending = "";
    private boolean running, closed;
    private int frame;
    private final LongConsumer delay;

    public DemoMonitor() { this(SystemClock::sleep); }
    public DemoMonitor(LongConsumer delay) { this.delay = delay; }

    @Override public void write(byte[] data) throws IOException {
        String cmd = new String(data, StandardCharsets.US_ASCII);
        if (cmd.equals("ELRSUID?\n")) pending = "ELRSUID SET\n";
        else if (cmd.equals("WATCH 600\n")) {
            pending = "WATCHING\nLOCK\n";
            running = true;
        } else if (cmd.equals("\n")) running = false;
        else throw new IOException("Unexpected demo command");
    }

    @Override public int read(byte[] bytes) throws IOException {
        if (closed) throw new IOException("Closed");
        String lines = pending;
        pending = "";
        if (lines.isEmpty() && running) {
            delay.accept(32);
            int k = frame++, time = 64 + k * 32, slots = k / 8 + 1;
            int roll = (int)(1500 + 240 * Math.sin(k / 11.));
            lines = "C " + time + " " + roll + " 1500 989 1500 1000 1503 2000 1000 1000\n";
            if (k % 8 == 0) {
                lines += "LINK " + time + " 93 52 0 4 1\n";
                if (k % 160 == 0) lines += "MODE " + (time + 1) + " ANGL*\nBAT " + (time + 2) + " 0 0 0\n";
                lines += "STAT " + (time+3) + " " + (k+slots+5) + " 0 1 1 " + (k+1) + " 1 64 " + slots +
                        " " + slots + " " + slots + " 0 1024 0 0 3 3\n";
            }
        }
        byte[] data = lines.getBytes(StandardCharsets.US_ASCII);
        System.arraycopy(data, 0, bytes, 0, data.length);
        return data.length;
    }

    @Override public void close() { closed = true; }
}

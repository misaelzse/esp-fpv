package org.espdroid.app.stream;

import java.nio.charset.StandardCharsets;

/** Splits the bytes of the serial port into video rows and lines of text, which the firmware mixes. */
public final class StreamReader {
    public interface Output {
        void row(VideoRow row);
        void line(String text);
        /** The color of the row before it, from firmware that sends color. */
        default void color(ColorRow row) {}
    }

    private static final int MAX_LINE = 1024;
    private static final int LARGEST_PACKET = RowPacket.HEADER + RowPacket.MAX_WIDTH + RowPacket.CHECKSUM;

    private final Output output;
    private final byte[] line = new byte[MAX_LINE];
    private int lineLength;
    private boolean spoiled;
    private byte[] pending = new byte[2 * LARGEST_PACKET];
    private int length;
    private int damaged;

    public StreamReader(Output output) {
        this.output = output;
    }

    /** Packets with a wrong checksum so far. */
    public int damaged() {
        return damaged;
    }

    public void push(byte[] data, int count) {
        if (length + count > pending.length) pending = java.util.Arrays.copyOf(pending, length + count);
        System.arraycopy(data, 0, pending, length, count);
        length += count;
        int at = 0;
        while (at < length) {
            int used = take(at);
            if (used == 0) break;
            at += used;
        }
        System.arraycopy(pending, at, pending, 0, length - at);
        length -= at;
    }

    /** Handles what starts at `at` and returns its size, or 0 if the rest of it has not arrived. */
    private int take(int at) {
        int available = length - at;
        if (pending[at] != RowPacket.MAGIC_0) return text(at);
        if (available < 2) return 0;
        if (pending[at + 1] != RowPacket.MAGIC_1) return text(at);
        if (available < RowPacket.HEADER) return 0;
        int size = RowPacket.size(pending, at);
        if (size == 0) return spoiled(at);
        if (available < size) return 0;
        if (!RowPacket.intact(pending, at, size)) {
            damaged++;
            return spoiled(at); /* a real packet may start inside this one */
        }
        if (spoiled) lineLength = 0;
        spoiled = false;
        if (RowPacket.color(pending, at)) output.color(RowPacket.parseColor(pending, at));
        else output.row(RowPacket.parse(pending, at));
        return size;
    }

    /** The pixels of a damaged packet look like text, so the line that they fall into is lost. */
    private int spoiled(int at) {
        spoiled = true;
        return text(at);
    }

    private int text(int at) {
        byte value = pending[at];
        if (value == '\n') {
            if (!spoiled) output.line(new String(line, 0, lineLength, StandardCharsets.US_ASCII));
            lineLength = 0;
            spoiled = false;
        } else if (value < ' ' && value != '\r') {
            spoiled = true; /* the end of a packet whose start was lost: no text has such bytes */
        } else if (value != '\r' && lineLength < MAX_LINE && !spoiled) {
            line[lineLength++] = value;
        }
        return 1;
    }
}

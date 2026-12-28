package org.espdroid.app.receiver;

import java.io.Closeable;
import java.io.IOException;

/** The two directions of a serial port. One thread uses it. */
public interface Link extends Closeable {
    /** A CH340 can also be connected to unrelated hardware. Only ask for its firmware identity. */
    default boolean serialBridge() { return false; }

    /** Waits a short time for data. Returns the bytes read, or 0 if nothing arrived. */
    int read(byte[] buffer) throws IOException;

    void write(byte[] data) throws IOException;

    @Override void close();
}

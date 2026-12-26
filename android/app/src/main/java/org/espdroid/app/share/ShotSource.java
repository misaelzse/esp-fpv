package org.espdroid.app.share;

import java.io.IOException;

/** Where the server takes pictures from. Several threads use it. */
interface ShotSource {
    /** Waits a short time for a picture newer than this number. Returns null if there is none. */
    Shot newerThan(long number) throws IOException, InterruptedException;
}

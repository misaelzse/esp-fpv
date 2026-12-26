package org.espdroid.app.share;

/** A picture ready to send. Each one has a higher number than the one before. */
record Shot(long number, byte[] jpeg) {}

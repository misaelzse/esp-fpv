package org.espdroid.app.stream;

/** The color of the grey row sent just before it. `pairs` is laid out as in ColorPlane. */
public record ColorRow(int picture, int index, int width, int height, byte[] pairs) {}

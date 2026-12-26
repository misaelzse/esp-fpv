package org.espdroid.app.stream;

/** One row of a grey picture. `gray` has one byte per pixel, from 0 for black to 255 for white. */
public record VideoRow(int picture, int index, int width, int height, boolean pal, boolean fourBits, byte[] gray) {}

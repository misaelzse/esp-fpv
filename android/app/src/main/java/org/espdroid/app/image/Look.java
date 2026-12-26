package org.espdroid.app.image;

/** How to show the picture. Steady removes noise and contrast uses the whole range from black to white. */
public record Look(Palette palette, boolean contrast, boolean steady) {
    public static final Look DEFAULT = new Look(Palette.GRAY, true, true);
}

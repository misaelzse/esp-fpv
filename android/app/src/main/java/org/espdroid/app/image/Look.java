package org.espdroid.app.image;

/**
 * How to show the picture. Steady removes noise and contrast uses the whole range from black to white. Color is the
 * one received from the drone. Only the grey palette shows it, because the others replace the greys by their own.
 */
public record Look(Palette palette, boolean contrast, boolean steady, boolean color) {
    public static final Look DEFAULT = new Look(Palette.GRAY, true, true, true);

    public Look(Palette palette, boolean contrast, boolean steady) {
        this(palette, contrast, steady, true);
    }

    public boolean tinted() {
        return color && palette == Palette.GRAY;
    }
}

package org.espdroid.app.image;

/** Turns greys into colors. It adjusts the contrast little by little, so that the picture does not flicker. */
public final class Toner {
    private static final float IGNORED = .01f;    /* of the pixels at each end: noise and the text over the video */
    private static final float MOST_GAIN = 3;     /* more would turn an empty picture into noise */
    private static final float SPEED = .1f;

    private final int[] table = new int[256];
    private float darkest = -1;
    private float brightest;

    public void paint(byte[] gray, Look look, int[] colors) {
        if (look.contrast()) measure(gray);
        else darkest = -1;
        prepare(look);
        for (int i = 0; i < gray.length; i++) colors[i] = table[gray[i] & 0xff];
    }

    private void measure(byte[] gray) {
        int[] count = new int[256];
        for (byte level : gray) count[level & 0xff]++;
        int ignored = (int) (gray.length * IGNORED);
        int low = 0;
        for (int passed = count[0]; passed <= ignored && low < 255; passed += count[low]) low++;
        int high = 255;
        for (int passed = count[255]; passed <= ignored && high > low; passed += count[high]) high--;
        if (darkest < 0) {
            darkest = low;
            brightest = high;
        } else {
            darkest += (low - darkest) * SPEED;
            brightest += (high - brightest) * SPEED;
        }
    }

    private void prepare(Look look) {
        float from = 0;
        float range = 255;
        if (look.contrast()) {
            float least = 255 / MOST_GAIN;
            float used = brightest - darkest;
            range = Math.max(used, least);
            /* A picture with few greys keeps its brightness: stretched from its darkest one, it would turn black. */
            float kept = (darkest + brightest) / 2 * (1 - range / 255);
            from = kept + (darkest - kept) * Math.min(1, used / least);
        }
        for (int level = 0; level < 256; level++) {
            int gray = Math.round((level - from) * 255 / range);
            table[level] = look.palette().color(Math.max(0, Math.min(255, gray)));
        }
    }
}

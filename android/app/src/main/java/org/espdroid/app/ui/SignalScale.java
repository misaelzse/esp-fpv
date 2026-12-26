package org.espdroid.app.ui;

import android.content.Context;
import android.content.res.TypedArray;
import android.graphics.Color;
import org.espdroid.app.R;

/** From red for no signal to green for the strongest. It has a meaning, so it is the same in every color scheme. */
final class SignalScale {
    private final int[] stops;

    SignalScale(Context context) {
        TypedArray colors = context.getResources().obtainTypedArray(R.array.signal_scale);
        stops = new int[colors.length()];
        for (int i = 0; i < stops.length; i++) stops[i] = colors.getColor(i, 0);
        colors.recycle();
    }

    int color(int strength) {
        float place = Math.max(0, Math.min(100, strength)) * (stops.length - 1) / 100f;
        int from = Math.min((int) place, stops.length - 2);
        float share = place - from;
        return Color.rgb(mix(Color.red(stops[from]), Color.red(stops[from + 1]), share),
                mix(Color.green(stops[from]), Color.green(stops[from + 1]), share),
                mix(Color.blue(stops[from]), Color.blue(stops[from + 1]), share));
    }

    private static int mix(int a, int b, float share) {
        return Math.round(a + (b - a) * share);
    }
}

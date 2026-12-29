package org.espdroid.app.ui;

import android.content.Context;
import android.content.res.TypedArray;
import android.graphics.Color;
import org.espdroid.app.R;

/** The meter starts in red and ends in the signal color of the current scheme. */
final class SignalScale {
    private final int[] stops;
    private final int simulated;

    SignalScale(Context context) {
        TypedArray colors = context.getResources().obtainTypedArray(R.array.signal_scale);
        stops = new int[colors.length()];
        for (int i = 0; i < stops.length; i++) stops[i] = colors.getColor(i, 0);
        colors.recycle();
        int live = ColorScheme.color(context, R.attr.signalColor);
        stops[stops.length - 1] = live;
        simulated = live == context.getColor(R.color.cyan) ? context.getColor(R.color.amber) : live;
    }

    int color(int strength) {
        return color(strength, false);
    }

    int color(int strength, boolean simulation) {
        float place = Math.max(0, Math.min(100, strength)) * (stops.length - 1) / 100f;
        int from = Math.min((int) place, stops.length - 2);
        float share = place - from;
        int next = simulation && from == stops.length - 2 ? simulated : stops[from + 1];
        return Color.rgb(mix(Color.red(stops[from]), Color.red(next), share),
                mix(Color.green(stops[from]), Color.green(next), share),
                mix(Color.blue(stops[from]), Color.blue(next), share));
    }

    private static int mix(int a, int b, float share) {
        return Math.round(a + (b - a) * share);
    }
}

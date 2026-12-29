package org.espdroid.app.ui;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.TypedValue;
import org.espdroid.app.R;

/** The colors of the controls and of the signal. Warnings and recording keep their own color in every scheme. */
enum ColorScheme {
    AMBER_AND_CYAN(R.style.AppTheme_Cyan, R.string.colors_amber_and_cyan),
    AMBER_AND_GREEN(R.style.AppTheme, R.string.colors_amber_and_green),
    GREEN(R.style.AppTheme_Green, R.string.colors_green),
    AMBER(R.style.AppTheme_Amber, R.string.colors_amber);

    private static final String KEY = "colors";

    final int theme;
    final int label;

    ColorScheme(int theme, int label) {
        this.theme = theme;
        this.label = label;
    }

    static ColorScheme saved(Context context) {
        String name = settings(context).getString(KEY, null);
        for (ColorScheme scheme : values()) if (scheme.name().equals(name)) return scheme;
        return AMBER_AND_CYAN;
    }

    void save(Context context) {
        settings(context).edit().putString(KEY, name()).apply();
    }

    private static SharedPreferences settings(Context context) {
        return context.getSharedPreferences("screen", Context.MODE_PRIVATE);
    }

    static int color(Context themed, int attribute) {
        TypedValue value = new TypedValue();
        themed.getTheme().resolveAttribute(attribute, value, true);
        return value.data;
    }
}

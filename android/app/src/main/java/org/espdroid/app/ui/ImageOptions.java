package org.espdroid.app.ui;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.AttributeSet;
import android.widget.LinearLayout;
import android.widget.Switch;
import org.espdroid.app.R;
import org.espdroid.app.image.Look;
import org.espdroid.app.image.Palette;
import org.espdroid.app.stream.Picture;

/** Image adjustments also affect saved media. Cropping is local to this viewer session. */
public final class ImageOptions extends LinearLayout {
    private final SharedPreferences settings;
    private Picture picture;
    private ViewerOverlay screen;
    private Switch contrast;
    private Switch steady;
    private Switch fill;

    public ImageOptions(Context context, AttributeSet attrs) {
        super(context, attrs);
        settings = context.getSharedPreferences("image", Context.MODE_PRIVATE);
    }

    @Override protected void onFinishInflate() {
        super.onFinishInflate();
        contrast = findViewById(R.id.contrast);
        steady = findViewById(R.id.steady);
        fill = findViewById(R.id.fill);
        contrast.setOnClickListener(v -> change(picture.look().palette()));
        steady.setOnClickListener(v -> change(picture.look().palette()));
        fill.setOnClickListener(v -> screen.setFill(fill.isChecked()));
        findViewById(R.id.gray).setOnClickListener(v -> change(Palette.GRAY));
        findViewById(R.id.heat).setOnClickListener(v -> change(Palette.HEAT));
        findViewById(R.id.night).setOnClickListener(v -> change(Palette.NIGHT));
    }

    void begin(ViewerOverlay viewer, Picture source) {
        screen = viewer;
        picture = source;
        Palette palette;
        try {
            palette = Palette.valueOf(settings.getString("palette", Look.DEFAULT.palette().name()));
        } catch (IllegalArgumentException unknown) {
            palette = Look.DEFAULT.palette();
        }
        contrast.setChecked(settings.getBoolean("contrast", Look.DEFAULT.contrast()));
        steady.setChecked(settings.getBoolean("steady", Look.DEFAULT.steady()));
        fill.setChecked(false);
        screen.setFill(false);
        screen.findViewById(R.id.quick_fit).setOnClickListener(v -> {
            fill.toggle();
            screen.setFill(fill.isChecked());
        });
        apply(palette);
    }

    void end() {
        picture = null;
        if (screen != null) screen.findViewById(R.id.quick_fit).setOnClickListener(null);
        screen = null;
    }

    private void change(Palette palette) {
        apply(palette);
        settings.edit().putString("palette", palette.name())
                .putBoolean("contrast", contrast.isChecked()).putBoolean("steady", steady.isChecked()).apply();
    }

    private void apply(Palette palette) {
        picture.setLook(new Look(palette, contrast.isChecked(), steady.isChecked()));
        findViewById(R.id.gray).setSelected(palette == Palette.GRAY);
        findViewById(R.id.heat).setSelected(palette == Palette.HEAT);
        findViewById(R.id.night).setSelected(palette == Palette.NIGHT);
    }
}

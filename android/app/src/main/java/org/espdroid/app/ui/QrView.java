package org.espdroid.app.ui;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.util.AttributeSet;
import android.view.View;
import org.espdroid.app.share.QrCode;

/** Dark on white with the margin of the standard, because many readers fail with inverted colors. */
public final class QrView extends View {
    private static final int MARGIN = 4;
    private static final int SQUARES = QrCode.SIZE + 2 * MARGIN;

    private final Paint ink = new Paint();
    private QrCode code;

    public QrView(Context context, AttributeSet attrs) {
        super(context, attrs);
        ink.setColor(Color.BLACK);
    }

    void show(QrCode next) {
        code = next;
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        if (code == null) return;
        canvas.drawColor(Color.WHITE);
        // Whole pixels keep every square the same size.
        int size = Math.min(getWidth(), getHeight()) / SQUARES;
        int left = (getWidth() - QrCode.SIZE * size) / 2;
        int top = (getHeight() - QrCode.SIZE * size) / 2;
        for (int row = 0; row < QrCode.SIZE; row++) {
            for (int column = 0; column < QrCode.SIZE; column++) {
                if (!code.dark(row, column)) continue;
                int x = left + column * size;
                int y = top + row * size;
                canvas.drawRect(x, y, x + size, y + size, ink);
            }
        }
    }
}

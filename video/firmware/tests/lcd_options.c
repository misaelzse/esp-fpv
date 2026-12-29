// SPDX-License-Identifier: GPL-3.0-only
// Print the nine BOOT menu selections with the same drawing code as the LCD.
// Host only. Pipe stdout to a PPM reader. See docs/c5-lcd.md.
#include <stdio.h>
#include "drawing.h"

enum { WIDTH = 320, HEIGHT = 172, GAP = 8, COLUMNS = 3, ROWS = 3 };
_Static_assert(ITEMS == COLUMNS * ROWS, "Update the gallery for the new menu");

int main(void)
{
    lcd_info_t info = {
        .page = SCREEN_MENU, .channel = "B1", .mhz = 5733,
        .sd = true, .present = true, .automatic = true, .meter = true
    };
    uint16_t row[WIDTH];
    const int w = WIDTH * COLUMNS + GAP * (COLUMNS - 1);
    const int h = HEIGHT * ROWS + GAP * (ROWS - 1);
    printf("P6\n%d %d\n255\n", w, h);
    for (int y = 0; y < h; y++) {
        int line = y % (HEIGHT + GAP);
        for (int col = 0; col < COLUMNS; col++) {
            info.item = (y / (HEIGHT + GAP)) * COLUMNS + col;
            if (line < HEIGHT) search_row(row, line, &info);
            for (int x = 0; x < WIDTH + (col + 1 < COLUMNS ? GAP : 0); x++) {
                if (x >= WIDTH || line >= HEIGHT) {
                    fwrite("\x19\x1b\x1b", 1, 3, stdout);
                    continue;
                }
                unsigned pixel = __builtin_bswap16(row[x]);
                putchar((pixel >> 11) << 3);
                putchar(((pixel >> 5) & 63) << 2);
                putchar((pixel & 31) << 3);
            }
        }
    }
    return fflush(stdout) == EOF || ferror(stdout);
}

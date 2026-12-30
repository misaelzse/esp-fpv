// SPDX-License-Identifier: GPL-3.0-only
// Print the LCD screens side by side with the same drawing code as the board.
// Host only. Usage: lcd_gallery screens|menu en|es > picture.ppm. See docs/c5-lcd.md.
#include <stdio.h>
#include <string.h>
#include "drawing.h"

enum { WIDTH = 320, HEIGHT = 172, GAP = 8, COLUMNS = 2 };

static lcd_info_t live(void)
{
    return (lcd_info_t){
        .channel = "B1", .mhz = 5733, .sd = true, .present = true, .automatic = true, .meter = true
    };
}

// Startup, scan, no signal and manual tuning.
static lcd_info_t screen(int i)
{
    lcd_info_t info = live();
    info.boot = i == 0;
    if (i == 1) {
        info.scan = true;
        info.channel = "B3";
        info.mhz = 5771;
        memcpy(info.seen, (uint8_t[6]){255, 255, 3}, 6);
        memcpy(info.hits, (uint8_t[6]){0, 8, 0}, 6);
    }
    if (i == 3) info.page = SCREEN_MANUAL;
    return info;
}

static lcd_info_t option(int i)
{
    lcd_info_t info = live();
    info.page = SCREEN_MENU;
    info.item = i;
    return info;
}

int main(int argc, char **argv)
{
    if (argc != 3 || (strcmp(argv[1], "screens") && strcmp(argv[1], "menu")) ||
        (strcmp(argv[2], "en") && strcmp(argv[2], "es"))) {
        fprintf(stderr, "usage: lcd_gallery screens|menu en|es\n");
        return 2;
    }
    const bool menu = !strcmp(argv[1], "menu"), english = !strcmp(argv[2], "en");
    const int count = menu ? ITEMS : 4, rows = (count + COLUMNS - 1) / COLUMNS;
    const int w = WIDTH * COLUMNS + GAP * (COLUMNS - 1), h = HEIGHT * rows + GAP * (rows - 1);
    printf("P6\n%d %d\n255\n", w, h);
    for (int y = 0; y < h; y++) {
        const int line = y % (HEIGHT + GAP);
        for (int col = 0; col < COLUMNS; col++) {
            const int i = y / (HEIGHT + GAP) * COLUMNS + col;
            const bool inside = line < HEIGHT && i < count;
            uint16_t row[WIDTH];
            if (inside) {
                lcd_info_t info = menu ? option(i) : screen(i);
                info.english = english;
                search_row(row, line, &info);
            }
            for (int x = 0; x < WIDTH + (col + 1 < COLUMNS ? GAP : 0); x++) {
                if (x >= WIDTH || !inside) {
                    fwrite("\x19\x1b\x1b", 1, 3, stdout);
                    continue;
                }
                const unsigned pixel = __builtin_bswap16(row[x]);
                putchar((pixel >> 11) << 3);
                putchar(((pixel >> 5) & 63) << 2);
                putchar((pixel & 31) << 3);
            }
        }
    }
    return fflush(stdout) == EOF || ferror(stdout);
}

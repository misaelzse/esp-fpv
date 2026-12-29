// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"

enum { LCD_WIDTH=320, LCD_HEIGHT=172, LCD_ROWS=8, LCD_SELECT=23 };
#ifdef LCD_LOCAL_STORAGE
enum { LCD_CLOCK=60000000 };
#else
enum { LCD_CLOCK=40000000 };
#endif
esp_err_t lcd_start(void);
esp_err_t lcd_orient(bool turn);
// Rectangles may be tall and narrow if the total fits in one DMA tile.
esp_err_t lcd_push(int x, int y, int w, int h, const uint16_t *pixels);
// Streaming uses two tiles. Wait for the previous transfer before reusing its tile.
esp_err_t lcd_stream_push(int x,int y,int w,int h,const uint16_t *pixels);
esp_err_t lcd_finish(void);
void lcd_light(bool on);

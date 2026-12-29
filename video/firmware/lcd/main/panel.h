// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"

enum { LCD_WIDTH=320, LCD_HEIGHT=172, LCD_ROWS=8, LCD_CLOCK=40000000 };
esp_err_t lcd_start(void);
esp_err_t lcd_orient(bool turn);
esp_err_t lcd_push(int x, int y, int w, int h, const uint16_t *pixels);
// Streaming uses two tiles. Wait for the previous transfer before reusing its tile.
esp_err_t lcd_stream_push(int x,int y,int w,int h,const uint16_t *pixels);
esp_err_t lcd_finish(void);
void lcd_light(bool on);

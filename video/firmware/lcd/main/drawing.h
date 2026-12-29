// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>

static inline uint16_t lcd_rgb(unsigned r,unsigned g,unsigned b)
{
    return __builtin_bswap16((uint16_t)(((r&248)<<8)|((g&252)<<3)|(b>>3)));
}
void text_row(uint16_t *row,int width,int y,int x,int top,int scale,const char *text,uint16_t color);
void pattern_row(uint16_t *row, int y, int test, int view);
typedef struct {
    const char *channel;
    int mhz;
    unsigned progress;
    bool scan,wide,sd,pause;
} lcd_info_t;
void search_row(uint16_t *row,int y,const lcd_info_t *info);

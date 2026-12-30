// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>

static inline uint16_t lcd_rgb(unsigned r,unsigned g,unsigned b)
{
    return __builtin_bswap16((uint16_t)(((r&248)<<8)|((g&252)<<3)|(b>>3)));
}
void text_row(uint16_t *row,int width,int y,int x,int top,int scale,const char *text,uint16_t color);
void pattern_row(uint16_t *row,int y,int test,int view,bool english);
enum {
    SCREEN_LIVE,SCREEN_MENU,SCREEN_MANUAL,SCREEN_FILES,SCREEN_ERASE=4,SCREEN_FORMATTING,
    SCREEN_CARD_READY,SCREEN_CARD_ERROR,SCREEN_PREFS,SCREEN_SAVED,SCREEN_SAVING,SCREEN_NO_CARD
};
enum { ITEM_CHANNEL,ITEM_SCAN,ITEM_SIZE,ITEM_COLOR,ITEM_AUTO,ITEM_METER,ITEM_LANGUAGE,ITEM_SAVE,ITEM_FORMAT,ITEM_BACK,ITEMS };
typedef struct {
    const char *channel;
    int mhz;
    uint8_t seen[6],hits[6];
    bool scan,wide,sd,pause,boot,present,gray,automatic,meter,english;
    unsigned page,item,value;
    uint32_t elapsed;
} lcd_info_t;
enum { METER_W=20,METER_H=102 };
// Fits entirely in the 45 px left margin of 4:3 video.
void detail_row(uint16_t *dst,int y,const lcd_info_t *info,const char *standard);
void meter_row(uint16_t *dst,int y,int strength);
void search_row(uint16_t *row,int y,const lcd_info_t *info);

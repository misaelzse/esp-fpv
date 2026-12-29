// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <stddef.h>

enum { VIEW_HEIGHT=172, VIEW_WIDTH=320, FIT_PIXELS=229, MAX_LINES=288, COLOR_GROUPS=40 };
typedef struct {
    uint16_t x, width, pixels, source, height;
    int16_t row[MAX_LINES];
    struct {uint8_t left,weight;} column[FIT_PIXELS];
    uint8_t end[COLOR_GROUPS];
} lcd_layout_t;

// Fixed centers preserve repeated OSD rows across a late, skipped or
// progressive field. Only the format or crop changes the source grid.
bool layout_make(lcd_layout_t *p,unsigned height,bool wide);
// Leave one TV field between captures. When the panel is still busy, try
// again on the next field instead of putting half of a new one in the queue.
static inline bool field_due(uint32_t field,uint32_t previous,bool started,bool wide,unsigned backlog)
{
    if(started && field-previous<2u)return false;
    return backlog<=(wide?1u:5u);
}
// A long SD write can leave us halfway through a TV field. Never paint
// its lower half over the previous picture. The next field starts fresh.
static inline bool field_start_ok(unsigned line,unsigned height,bool wide)
{
    if(height!=240&&height!=288)return false;
    unsigned span=wide?(height*VIEW_HEIGHT+120)/240:height;
    unsigned first=(height-span)/2;
    return line<=first+2;
}
// One color estimate serves four rows. If its first burst was unusable
// (including at the DMA ring wrap), retry on the next valid luma row.
// Once a burst has been confirmed in this field we can use the two
// remaining lines too. Silence or a monochrome source costs two attempts.
static inline bool try_color_row(unsigned row,unsigned valid,unsigned colored,bool burst)
{
    unsigned group=row/4;
    unsigned prior=(valid>>(4*group))&15u;
    return !(colored&(1u<<group)) && (burst||!(prior&(prior-1u)));
}
void color_setup(void);
// Within one strip only. The caller discards completely missing strips.
static inline int nearest_line(unsigned mask,int row,int height)
{
    if(!mask||row<0||row>=height||height>16)return -1;
    if(mask&(1u<<row))return row;
    for(int d=1;d<height;d++){
        if(row>=d&&(mask&(1u<<(row-d))))return row-d;
        if(row+d<height&&(mask&(1u<<(row+d))))return row+d;
    }
    return -1;
}
void video_row(uint16_t *dst,const lcd_layout_t *p,const uint8_t *gray,const uint8_t *color);
void demo_row(uint8_t *gray,uint8_t *color,unsigned width,unsigned y,uint32_t time);

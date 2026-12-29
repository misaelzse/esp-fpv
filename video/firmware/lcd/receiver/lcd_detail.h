// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "lcd_rows.h"
#include "vidcap.h"
#include <string.h>

// Probe one of every three luma samples on each discarded 4:3 line.
// Keep the previous unmodified row across strips. Never hold a queue pointer.
typedef struct {
    int top, hole;
    uint32_t at;
    uint8_t upper[240];
} lcd_detail_t;

static inline void detail_skip(lcd_detail_t *s,int line,uint32_t at)
{
    s->hole=line;
    s->at=at;
}

static inline void detail_apply(lcd_detail_t *s,vc_tracker_t *t,const lcd_layout_t *p,
                                int line,uint8_t *gray)
{
    if(p->source!=240)return;
    uint8_t value[80];
    bool ready=line>=2&&s->top==line-2&&s->hole==line-1&&
        vc_thin_strokes(t,s->at,s->upper,gray,value);
    if(line+1<p->height&&p->row[line+1]<0){
        memcpy(s->upper,gray,240);
        s->top=line;
    }
    if(!ready)return;
    // Requiring two adjacent probes rejects single clicks. Keep the
    // original line everywhere outside a white stroke on a dark border.
    for(int i=0;i<80;i++){
        if(value[i]<180||!((i>0&&value[i-1]>=180)||(i<79&&value[i+1]>=180)))continue;
        for(int x=3*i;x<3*i+3;x++){
            if(gray[x]<80)gray[x]=(gray[x]+3*value[i]+2)/4;
        }
    }
}

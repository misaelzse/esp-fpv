// SPDX-License-Identifier: GPL-3.0-only
// Keep a DMA tile pending until the next transfer, on the actual 21 JPEG slots.
#include <assert.h>
#include <stdio.h>
#include <stdint.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
#include "lcd_stream.h"
#include "lcd_rows.h"
#include "lcd_repair.h"
#include "drawing.h"
#include "lcd_clip.h"
#include "card/memory.h"

enum { LCD_HEIGHT=172,LCD_WIDTH=320,LCD_ROWS=8,pdTRUE=1,ESP_OK=0 };
#define pdMS_TO_TICKS(a) (a)
#define ESP_ERROR_CHECK(a) assert(!(a))
static void vTaskDelay(int ticks){(void)ticks; abort();}
static unsigned clock_ms;
static uint32_t stamp(void){return clock_ms;}
static const uint16_t *inflight;
static int nbytes;
static uint16_t arena[2][LCD_WIDTH*LCD_ROWS],snap[LCD_WIDTH*LCD_ROWS];
static unsigned switches,dma_checked,previews,complete;
static int lcd_finish(void){
    if(inflight){assert(!memcmp(inflight,snap,nbytes));dma_checked++;}
    inflight=NULL;
    return 0;
}
static int lcd_push(int x,int y,int w,int h,const uint16_t *buf){
    assert(buf!=inflight&&x>=0&&y>=0&&x+w<=LCD_WIDTH&&y+h<=LCD_HEIGHT&&w*h<=LCD_WIDTH*LCD_ROWS);
    assert(!lcd_finish());
    memcpy(snap,buf,nbytes=2*w*h);inflight=buf;return 0;
}
#define lcd_stream_push lcd_push
static void *pending,*queue[21];
static unsigned head,tail;
static bool own[21];
static int xQueuePeek(void *q,void *out,int t){
    (void)t;assert(q==pending);if(head==tail)return 0;
    memcpy(out,queue+head%21,sizeof(void*));return 1;
}
static int xQueueReceive(void *q,void *out,int t){
    if(!xQueuePeek(q,out,t))return 0;
    head++;return 1;
}
static void release(void *s);
#include "paint.inc"

static strip_t slots[21];
static void release(void *v){
    strip_t *s=v;int i=s-slots;
    assert(i>=0&&i<21&&own[i]);own[i]=false;
}
static unsigned f;
static void inject(unsigned y,unsigned mask,uint32_t which_view){
    unsigned i=tail%21;
    assert(!own[i]&&(mask&255)&&y<=168);
    own[i]=true;
    strip_t *s=slots+i;
    s->x=output.x;s->y=y;s->w=output.width;s->h=y==168?4:8;
    s->valid=mask&(y==168?15:255);
    s->view=which_view;s->frame=f;s->colored=y==168?1:3;
    memset(s->gray,(f%200)+28,output.source*s->h);
    memset(s->tint,0xc5,sizeof s->tint);
    queue[i]=s;tail++;
}
static uint8_t expected[21][JPEG_SPARE];static unsigned expected_len;
static void preview(const jpeg_t *j,unsigned length){
    assert(length==expected_len);
    for(unsigned i=0;i<length/512;i++)assert(!memcmp(j->page[i],expected[i],512));
    previews++;
}
static void reference(void){
    jpeg_t j={0};
    for(unsigned i=0;i<21;i++)j.page[i]=expected[i];
    jpeg_begin(&j);
    uint8_t gray[8*240],c[2][40];
    memset(c,0xc5,sizeof c);memset(gray,(f%200)+28,sizeof gray);
    for(unsigned i=0;i<21;i++)jpeg_strip(&j,gray,&c[0][0],3);
    expected_len=jpeg_end(&j);
    assert(expected_len);
}
static void change(bool wide,bool rec,bool usb,bool live){
    switches++;
    uint32_t last=view;
    stream_quiet();
    assert(head==tail&&!inflight);
    for(int i=0;i<21;i++)assert(!own[i]);
    if(clip_status().open&&!rec){
        assert(clip_finish(clock_ms));
        check_index(files+count-1,clip_status().frames);
    }
    if(!clip_status().open&&rec)assert(clip_start(clock_ms,true));
    clip_preview(usb?preview:NULL,rec);
    if(!live)return;
    unsigned crop=wide&&!rec&&!usb;
    stream_set(STREAM_ON|STREAM_METER|(crop?STREAM_WIDE:0)|(rec?STREAM_RECORD:0)|(usb?STREAM_USB:0));
    assert(view!=last);
    // A late entry tagged with the old generation must be ignored.
    inject(0,255,last);
    stream_paint();assert(!inflight);
}
static void feed(int short_at,int loss,int span){
    f++;clock_ms+=67;
    bool usb=view&STREAM_USB,rec=view&STREAM_RECORD;
    if(usb||rec)reference();
    unsigned before=previews,prior=clip_status().frames;
    for(int y=0;y<172;y+=8){
        if(y>=loss&&y<loss+span)continue;
        if(short_at>=0&&y>=short_at)break;
        inject(y,255,view);
        if(tail-head>6)stream_paint();
    }
    if(short_at<0){
        while(head<tail)stream_paint();
        assert(!io_error&&(!usb||previews==before+1));
        if(rec){
            assert(clip_status().frames==prior+1);
            file_t *s=files+count-1;
            for(unsigned i=0;i<expected_len/512;i++)
                assert(!memcmp(s->data+s->size-expected_len+i*512,expected[i],512));
        }
        complete++;
    }
}
int main(void){
    tile[0]=arena[0];tile[1]=arena[1];color_setup();
    for(unsigned i=0;i<21;i++)clip_page(i,slots[i].gray+8*240);
    for(int i=0;i<10;i++){
       change(true,false,false,true);
       feed(-1,72,16);feed(144,16,8);
       change(true,false,true,true);
       feed(-1,0,8);feed(160,8,16);
       change(false,false,false,false);
       change(true,false,false,true);
       feed(-1,88,16);feed(160,96,8);
       change(true,true,true,true);
       for(int t=0;t<147;t++)feed(-1,(t%18)*8,t%2?16:8);
       feed(144,32,8);
       change(true,true,false,true);
       feed(-1,80,16);feed(160,8,16);
       change(true,false,false,false);
       change(true,false,false,true);
       feed(-1,0,16);feed(80,32,8);
       change(false,false,true,true);
       feed(-1,112,8);feed(104,24,16);
       change(false,false,false,false);
    }
    assert(!inflight&&!opens&&count==10&&!clip_status().open);
    for(unsigned i=0;i<count;i++)free(files[i].data);
    printf("ok switches=%u complete=%u dma_fences=%u previews=%u finished_avis=%u\n",switches,complete,dma_checked,previews,count);
}

// SPDX-License-Identifier: GPL-3.0-only
#include <stdio.h>
#include <stdint.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
#include <assert.h>
#include "lcd_stream.h"
#include "lcd_rows.h"
#include "lcd_repair.h"
#include "drawing.h"
enum { LCD_HEIGHT=172, LCD_WIDTH=320, LCD_ROWS=8, pdTRUE=1, ESP_OK=0,MAX_FRAMES=4 };
#define pdMS_TO_TICKS(x) (x)
static void overlay(uint16_t *dst,unsigned w,unsigned y,uint32_t v,unsigned e){(void)dst;(void)w;(void)y;(void)v;(void)e;}
static void sidebar(const lcd_layout_t *p){(void)p;}
static unsigned stamp(void){return 1000;}
typedef struct {uint32_t started;} clip_status_t;
static clip_status_t clip_status(void){return (clip_status_t){0};}
static void vTaskDelay(int x){(void)x;abort();}
typedef int esp_err_t;
static uint16_t arena[2][LCD_WIDTH*LCD_ROWS],panel[172][320],shadow[LCD_WIDTH*LCD_ROWS];
static uint16_t *tile[2]={arena[0],arena[1]};
static const uint16_t *inflight;
static int npixels,spi,fences;
static esp_err_t lcd_finish(void){
    if(inflight)assert(!memcmp(inflight,shadow,npixels*2));
    inflight=NULL;
    fences++;
    return 0;
}
static int lcd_stream_push(int x,int y,int w,int h,const uint16_t *buf){
    spi++;
    assert(y>=0&&y+h<=172&&x>=0&&x+w<=320&&h<=8);
    assert(buf!=inflight);
    if(inflight)assert(!memcmp(inflight,shadow,npixels*2));
    for(int i=0;i<h;i++)memcpy(&panel[y+i][x],&buf[w*i],2*w);
    inflight=buf; npixels=w*h; memcpy(shadow,buf,2*w*h);
    return 0;
}
static uint8_t avi[172][240],uv[172][40];
static unsigned avicount;
static bool clip_feed(uint32_t f,unsigned y,const uint8_t *gray,const uint8_t *tint,unsigned mask,uint32_t ms){
    (void)ms;
    if(f==1){
        assert(y%8==0&&y<168);
        memcpy(avi[y],gray,240*8);
        for(unsigned i=0;i<8;i++){
            unsigned group=i/4;
            if((mask>>group)&1)memcpy(uv[y+i],tint+group*40,40);
            else memset(uv[y+i],136,40);
        }
        avicount+=8;
    }
    return true;
}
static lcd_layout_t output;
static lcd_counts_t stats;
static uint32_t view;
static void *pending;
static bool can_peek=true;
static unsigned destination=STREAM_RECORD;
static void *queue[52];static unsigned drain,nq;
static int xQueueReceive(void *q, void *out, int ticks){
    (void)q;(void)ticks;
    if(drain>=nq)return 0;
    memcpy(out,&queue[drain++],sizeof(void*));return 1;
}
static int xQueuePeek(void *q,void *out,int ticks) __attribute__((unused));
static int xQueuePeek(void *q,void *out,int ticks){
    (void)q;assert(ticks>=0&&ticks<=2);
    if(!can_peek)return 0;
    if(drain>=nq)return 0;
    memcpy(out,&queue[drain],sizeof(void*));return 1;
}
static void release(void *p){(void)p;}
#include "stream.inc"
static strip_t strips[52];
static uint16_t intended[172][320];
static uint8_t data[172][320],tints[172][40];
static int n=0;
static void generate(uint32_t f,bool wide,int first,int len,int tc,int seed,int noColor,int flat){
    for(unsigned y=0;y<172;y+=8){
        strip_t *s=&strips[nq];
        *s=(strip_t){.view=view,.frame=f,.w=output.width,.x=output.x,.y=y,.h=y==168?4:8};
        for(unsigned i=0;i<s->h;i++){
            int z=(int)(y+i);
            uint8_t *gray=s->gray+i*output.source;
            uint8_t *tint=s->tint[i/4];
            int delta=flat?0:z;
            for(int x=0;x<output.source;x++)gray[x]=f==1?(24+delta+((x^seed)%20)):200;
            int tone=tc?0xc5:0x88;
            if(tc==2){
                // Opposite linear Cb and Cr ramps across four-row groups.
                int cb=2*(z/4-first/4+1)+1;
                cb=cb<0?0:cb>15?15:cb;
                tone=(cb<<4)|(15-cb);
            }
            memset(tint,f==1?tone:0x38,40);
            if(f==1){
                video_row(intended[z]+output.x,&output,gray,tc?tint:NULL);
                memcpy(data[z],gray,output.source);
                memcpy(tints[z],tint,40);
            }
            bool lost=f==1&&z>=first&&z<first+len;
            if(!lost){
                s->valid|=1u<<i;
                if(tc&&(noColor<0||(z/4!=noColor)))s->colored|=1u<<(i/4);
            }else memset(gray,0xce,output.source);
        }
        if(s->valid)queue[nq++]=s;
    }
    (void)wide;
}
static int run(const char *desc,int first,int length,bool wide,int tc,int noColor,int flat,bool quiet){
    assert(!inflight);
    drain=nq=next=which=version=frame=avicount=spi=fences=io_error=0;
    stats=(lcd_counts_t){0};
    view=STREAM_ON|(wide?STREAM_WIDE:destination);
    layout_make(&output,240,wide);
    memset(panel,0,sizeof panel);memset(uv,0,sizeof uv);memset(avi,0,sizeof avi);
    generate(1,wide,first,length,tc,n++,noColor,flat);
    const unsigned stop=nq;
    generate(2,wide,-1,0,tc,0,-1,0);
    while(drain<stop)stream_paint();
    // Force processing of the last missing tail using one strip of the next field.
    uint16_t prev[8][320];memcpy(prev,panel,sizeof prev);
    stream_paint();
    lcd_finish();memcpy(panel,prev,sizeof prev);
    unsigned wrong=0,errY=0,errC=0,stale=0;
    for(unsigned y=0;y<172;y++){
        for(unsigned x=0;x<output.pixels;x++){
            int col=output.x+x;
            if(panel[y][col]!=intended[y][col])wrong++;
            if(!panel[y][col])stale++;
        }
        if(!wide&&y<168){
            for(unsigned x=0;x<240;x++)errY+=abs((int)data[y][x]-(int)avi[y][x]);
            for(unsigned x=0;x<40;x++)errC+=uv[y][x]!=tints[y][x];
        }
    }
    if(!quiet)printf("%-19s mode=%s missing=%3d..%3d rgbErr=%4u aviYAbs=%5u aviUVErr=%3u incomplete=%u Black=%4u spi=%d fences=%d\n",
        desc,wide?"wide":"4:3 ",first,first+length-1,wrong,errY,errC,!wide&&(avicount!=168),stale,spi,fences);
    return wrong+(wide?0:errC+errY+abs((int)avicount-168));
}

static unsigned rounded(unsigned x){return (x+(x<128?8:7))/16;}

static void check_color_filter(void)
{
    for(unsigned b=0;b<=240;b++)for(unsigned r=0;r<=240;r++)
        assert(tint_pack((b<<8)|r)==(rounded(b)<<4|rounded(r)));

    // Check the packed column and row operations against scalar channels.
    uint8_t samples[3][40],out[2][40];
    for(unsigned t=0;t<256;t++){
        for(unsigned y=0;y<3;y++)for(unsigned x=0;x<40;x++)
            samples[y][x]=t+x*43+y*79;
        smooth_tint(out[0],40,samples[0],samples[1],samples[2]);
        for(int x=0;x<40;x++){
            unsigned cb=0,cr=0;
            for(int dy=0;dy<3;dy++)for(int dx=-1;dx<=1;dx++){
                int col=x+dx<0||x+dx>=40?x:x+dx;
                unsigned v=samples[dy][col],weight=(dy==1?2:1)*(dx?1:2);
                cb+=(v>>4)*weight;
                cr+=(v&15)*weight;
            }
            assert(out[0][x]==(rounded(cb)<<4|rounded(cr)));
        }
    }
    // An unpainted neighbor must not color this strip, even at the same y.
    strip_t *here=&strips[0],*after=&strips[1];
    *here=(strip_t){.h=8,.view=1,.frame=7,.colored=3,.valid=255};
    *after=(strip_t){.h=8,.view=1,.frame=7,.colored=3,.valid=255,.y=8};
    memset(here->tint,0x88,sizeof here->tint);
    memset(after->tint,0x0c,sizeof after->tint);
    memset(edge_uv,0x48,sizeof edge_uv);
    edge_has_uv=true;next=0;queue[0]=after;drain=0;nq=1;
    for(int k=0;k<7;k++){
        after->frame=k==1?8:7;
        after->view=k==2?2:1;
        after->y=k==3?16:8;
        after->valid=k==4?240:255;
        after->colored=k==5?2:3;
        can_peek=k!=6;
        panel_colors(here,out);
        assert(!drain);
        for(int x=0;x<40;x++){
            assert(out[0][x]==0x88);
            assert(out[1][x]==(k?0x88:0x69));
        }
    }
    here->y=next=168;here->h=4;here->colored=1;
    can_peek=true;
    panel_colors(here,out);
    for(int x=0;x<40;x++)assert(out[0][x]==0x78);
    assert(!drain);
    puts("ok   LCD color filter, 58081 packed sums, 10240 samples, missing and stale neighbors");
}

int main(void)
{
    color_setup();
    check_color_filter();
    // The next field has a deliberately different tint. Its first rows must
    // never be borrowed for the previous field. Check the panel and JPEG input.
    for(int wide=0;wide<2;wide++){
        assert(!run("no loss",0,0,wide,1,-1,0,true));
        assert(!run("head",0,8,wide,1,-1,1,true));
        assert(!run("tail",160,12,wide,1,-1,1,true));
        assert(!run("gray",80,8,wide,0,-1,0,true));
        assert(run("no burst",0,0,wide,1,20,1,true)>0); // never invent valid color
        assert(!run("color strip",80,8,wide,2,-1,0,true));
        assert(!run("color strip plus tail",80,11,wide,2,-1,0,true));
        assert(!run("color after partial",84,7,wide,2,-1,0,true));
        assert(!run("two color strips",80,16,wide,2,-1,0,true));
        unsigned passed=0;
        for(int length=1;length<=16;length++)
            for(int first=1;first+length<168;first++)
                passed+=!run("interior",first,length,wide,1,-1,0,true);
        assert(passed==2536);
        can_peek=false;
        for(int length=1;length<=16;length++)
            for(int first=0;first+length<=172;first++)
                assert(!run("empty queue",first,length,wide,1,-1,1,true));
        can_peek=true;
    }
    destination=STREAM_USB;
    assert(!run("USB preview",80,8,0,1,-1,0,true));
    destination=STREAM_RECORD|STREAM_USB;
    assert(!run("record and preview",79,12,0,1,-1,0,true));
    // Suppress a damaged preview. A 24-row hole must not mint three strips.
    assert(run("long gap",72,24,0,1,-1,0,true)>0);
    puts("ok   LCD and JPEG repair, 2536 interior ramps and 2632 empty-queue cases per width");
    return 0;
}

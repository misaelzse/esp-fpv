// SPDX-License-Identifier: GPL-3.0-only
#include "lcd_rows.h"
#include "drawing.h"
#include <string.h>

bool layout_make(lcd_layout_t *p,unsigned height,bool wide,unsigned parity)
{
    if(!p || (height!=240 && height!=288))return false;
    p->source=wide?320:240;
    p->pixels=wide?VIEW_WIDTH:FIT_PIXELS;
    p->width=(p->pixels+1)&~1u; // pad the edge so each RGB565 row is DMA aligned
    p->x=(VIEW_WIDTH-p->width)/2;
    p->height=height;
    for(int i=0;i<MAX_LINES;i++)p->row[i]=-1;
    unsigned active=wide?(height*VIEW_HEIGHT+120)/240:height;
    unsigned top=(height-active)/2;
    // Quarter- and three-quarter-line offsets retain complementary detail in 4:3.
    for(unsigned y=0;y<VIEW_HEIGHT;y++){
        unsigned line=top+((4*y+(parity&1?3:1))*active)/(4*VIEW_HEIGHT);
        p->row[line]=y;
    }
    for(unsigned x=0;x<p->pixels;x++)
        p->column[x]=((2*x+1)*p->source)/(2*p->pixels);
    return true;
}

static uint16_t neutral[256];
static int16_t delta[256][3];
static uint16_t red[768],green[768],blue[768];
static int clip(int v){return v<0?0:(v>255?255:v);}
void color_setup(void)
{
    for(int i=0;i<768;i++){
        unsigned v=clip(i-256);
        red[i]=lcd_rgb(v,0,0);
        green[i]=lcd_rgb(0,v,0);
        blue[i]=lcd_rgb(0,0,v);
    }
    for(int i=0;i<256;i++){
        int cb=(i>>4)-8,cr=(i&15)-8;
        // The decoder quantizes Cb and Cr at 1/16. Use integer BT.601 conversion.
        delta[i][0]=256+(358*cr+8)/16;
        delta[i][1]=256-(88*cb+182*cr+8)/16;
        delta[i][2]=256+(452*cb+8)/16;
        neutral[i]=lcd_rgb(i,i,i);
    }
}

static inline uint16_t rgb_y(unsigned y,const int16_t *d)
{
    if(y<9||y>246)return neutral[y];
    return red[y+d[0]]|green[y+d[1]]|blue[y+d[2]];
}

#ifdef ESP_PLATFORM
__attribute__((section(".iram1.lcdrows"),noinline))
#endif
void video_row(uint16_t *dst,const lcd_layout_t *p,const uint8_t *gray,const uint8_t *color)
{
    if(!color){
        for(unsigned i=0;i<p->pixels;i++)dst[i]=neutral[gray[p->column[i]]];
    }else if(p->source==320){
        for(unsigned c=0;c<COLOR_GROUPS;c++){
            const int16_t *d=delta[color[c]];
            for(unsigned i=c*8;i<c*8+8;i++)dst[i]=rgb_y(gray[i],d);
        }
    }else{
        unsigned i=0;
        for(unsigned c=0;c<COLOR_GROUPS;c++){
            const int16_t *d=delta[color[c]];
            for(;i<p->pixels&&p->column[i]<6*(c+1);i++)dst[i]=rgb_y(gray[p->column[i]],d);
        }
    }
    if(p->width>p->pixels)dst[p->pixels]=0;
}

// The diagnostic replaces pixels after demodulation. Cache its two scan lines
// to avoid adding a variable division to every pixel of the timing trial.
void demo_row(uint8_t *gray,uint8_t *color,unsigned width,unsigned y,uint32_t time)
{
    static uint8_t bars[VIEW_WIDTH],ramp[VIEW_WIDTH],cells[COLOR_GROUPS];
    static unsigned cached;
    if(cached!=width){
        const uint8_t levels[8]={222,198,160,136,101,77,39,15};
        const uint8_t tones[8]={0x88,0x19,0xb1,0x24,0xee,0x5f,0xf7,0x88};
        for(unsigned x=0;x<width;x++){
            bool edge=x<3||x>=width-3;
            bars[x]=edge?241:levels[(8*x)/width];
            ramp[x]=edge?241:(x*255)/(width-1);
        }
        for(unsigned x=0;x<COLOR_GROUPS;x++)cells[x]=tones[x/5];
        cached=width;
    }
    if(y<4||y>=VIEW_HEIGHT-4)memset(gray,241,width);
    else memcpy(gray,y>=118?ramp:bars,width);
    memset(gray+(time*3)%(width-8),255,5);
    if(color){
        if(y>=118)memset(color,0x88,COLOR_GROUPS);
        else memcpy(color,cells,COLOR_GROUPS);
    }
}

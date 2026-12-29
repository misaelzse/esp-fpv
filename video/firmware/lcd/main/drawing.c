// SPDX-License-Identifier: GPL-3.0-only
#include "drawing.h"
#include <stdio.h>
#include <string.h>

// Five bits per row, values in reading order. Only the current scan line lives in RAM.
static const uint8_t letters[][7]={
 {'\0'}, {14,17,19,21,25,17,14},{4,12,4,4,4,4,14},{14,17,1,2,4,8,31},
 {30,1,1,14,1,1,30},{2,6,10,18,31,2,2},{31,16,16,30,1,1,30},{14,16,16,30,17,17,14},
 {31,1,2,4,8,8,8},{14,17,17,14,17,17,14},{14,17,17,15,1,1,14},
 {14,17,17,31,17,17,17},{30,17,17,30,17,17,30},{15,16,16,16,16,16,15},
 {30,17,17,17,17,17,30},{31,16,16,30,16,16,31},{31,16,16,30,16,16,16},
 {15,16,16,23,17,17,15},{17,17,17,31,17,17,17},{14,4,4,4,4,4,14},
 {7,2,2,2,2,18,12},{17,18,20,24,20,18,17},{16,16,16,16,16,16,31},
 {17,27,21,21,17,17,17},{17,25,25,21,19,19,17},{14,17,17,17,17,17,14},
 {30,17,17,30,16,16,16},{14,17,17,17,21,18,13},{30,17,17,30,20,18,17},
 {15,16,16,14,1,1,30},{31,4,4,4,4,4,4},{17,17,17,17,17,17,14},
 {17,17,17,17,17,10,4},{17,17,17,21,21,21,10},{17,17,10,4,10,17,17},
 {17,17,10,4,4,4,4},{31,1,2,4,8,16,31},
 {0,4,4,0,4,4,0},{0,0,0,31,0,0,0},{1,1,2,4,8,16,16},{0,0,0,0,0,6,6}
};
static const char symbols[]=" 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ:-/.";
_Static_assert(sizeof(symbols)-1==sizeof(letters)/7,"font map");

void text_row(uint16_t *row,int width,int y,int x,int top,int scale,const char *text,uint16_t ink)
{
    if(y<top||y>=top+7*scale) return;
    int index=(y-top)/scale;
    for(;*text && x<width;text++,x+=6*scale){
        const char *at=strchr(symbols,*text);
        uint8_t mask=letters[at?at-symbols:0][index];
        for(int c=0;c<5*scale;c++) if(x+c>=0&&x+c<width&&(mask&(16>>(c/scale)))) row[x+c]=ink;
    }
}
#define RGB lcd_rgb
static void paint(uint16_t *row,int x,int end,uint16_t ink)
{
    for(int i=x;i<end;++i)row[i]=ink;
}
void pattern_row(uint16_t *r,int y,int test,int view)
{
    const uint16_t white=RGB(246,251,255),ice=RGB(54,218,251),dark=RGB(6,16,29);
    paint(r,0,320,dark);
    if(y==0||y==171) paint(r,0,320,white); else r[0]=r[319]=white;
    if(y==4||y==167) paint(r,10,310,ice); else if(y>=10&&y<162) r[4]=r[315]=ice;
    if(y>=13&&y<=26){
        int d=y-13; paint(r,160-d,161+d,ice);
    }
    if(y>=26&&y<=36)paint(r,156,165,ice);
    text_row(r,320,y,24,18,2,"C5 / LCD",white);
    text_row(r,320,y,217,18,2,"320X172",white);
    if(y>=46&&y<=106){
        const uint16_t palette[]={RGB(255,0,0),RGB(0,255,0),RGB(0,0,255),
            RGB(0,255,255),RGB(255,0,255),RGB(255,255,0),RGB(255,255,255)};
        for(int i=0;i<7;i++)paint(r,20+40*i,58+40*i,palette[i]);
        if(test&1) for(int x=20;x<300;x++) r[x]=((x/10+y/10)&1)?white:dark;
    }
    if(y>=112&&y<128)for(int x=20;x<300;x++){
        int v=((x-20)/20)*255/13; r[x]=RGB(v,v,v);
    }
    if(y>=133&&y<159) paint(r,20,24,ice);
    text_row(r,320,y,32,140,2,"USB",ice);
    text_row(r,320,y,99,140,2,test&1?"CUADROS":"COLORES",white);
    text_row(r,320,y,235,140,2,view?"ANCHO":"4:3",ice);
}

void search_row(uint16_t *r,int y,const lcd_info_t *info)
{
    const uint16_t cyan=RGB(54,218,251),text=RGB(231,241,255),muted=RGB(146,170,189);
    const uint16_t bg=RGB(6,15,25),line=RGB(36,56,74);
    paint(r,0,320,bg);
    if(y>=16&&y<30)paint(r,20,24,cyan);
    text_row(r,320,y,32,16,2,"C5 / FPV",text);
    text_row(r,320,y,150,16,2,info->sd?"SD OK":"SD --",info->sd?cyan:muted);
    text_row(r,320,y,info->wide?241:262,16,2,info->wide?"ANCHO":"4:3",text);
    if(y==42)paint(r,20,300,line);
    const char *title=info->pause?"PAUSA":(info->scan?"BUSCANDO":"SIN VIDEO");
    text_row(r,320,y,161-9*(int)strlen(title),56,3,title,text);
    if(y>=91&&y<105){
        char label[22];
        if(info->mhz>0)
            snprintf(label,sizeof label,"%.4s  %4d MHZ",info->channel?info->channel:"--",info->mhz);
        else snprintf(label,sizeof label,"5.8 GHZ");
        text_row(r,320,y,161-6*(int)strlen(label),91,2,label,cyan);
    }
    if(y>=122&&y<125){
        paint(r,20,300,line);
        if(info->scan)paint(r,20,20+280*(info->progress>100?100:info->progress)/100,cyan);
    }
    text_row(r,320,y,22,144,1,"TOQUE / BUSCAR",muted);
    text_row(r,320,y,196,144,1,"MANTENER / VISTA",muted);
}

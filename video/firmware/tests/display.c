// SPDX-License-Identifier: GPL-3.0-only
#include <stdio.h>
#include <assert.h>
#include <stdint.h>
#include <string.h>
#include "drawing.h"
#include "key.h"

int main(int argc,char **argv)
{
    lcd_key_t k={0};
    assert(key_read(&k,1,0)==KEY_IDLE);
    assert(key_read(&k,1,810)==KEY_IDLE);
    assert(key_read(&k,0,820)==KEY_IDLE);
    assert(key_read(&k,0,860)==KEY_IDLE);
    assert(key_read(&k,1,930)==KEY_IDLE);
    assert(key_read(&k,0,948)==KEY_IDLE);
    assert(key_read(&k,1,960)==KEY_IDLE);
    assert(key_read(&k,1,989)==KEY_IDLE);
    assert(key_read(&k,0,1150)==KEY_IDLE);
    assert(key_read(&k,0,1185)==KEY_TAP);
    assert(key_read(&k,1,1250)==KEY_IDLE);
    assert(key_read(&k,1,1285)==KEY_IDLE);
    assert(key_read(&k,1,1985)==KEY_HOLD);
    assert(key_read(&k,1,2985)==KEY_IDLE);
    assert(key_read(&k,0,3210)==KEY_IDLE);
    assert(key_read(&k,0,3240)==KEY_IDLE);
    assert(key_read(&k,1,UINT32_MAX-120)==KEY_IDLE);
    assert(key_read(&k,1,UINT32_MAX-80)==KEY_IDLE);
    assert(key_read(&k,1,700)==KEY_HOLD);
    assert(lcd_rgb(255,0,0)==0x00f8&&lcd_rgb(0,255,0)==0xe007&&lcd_rgb(0,0,255)==0x1f00);
    uint16_t line[322]={0};
    FILE *out=argc>1?fopen(argv[1],"wb"):NULL;
    // Check every threshold including loss of lock, outliers and clipping.
    const int levels[]={-1,0,1,10,11,30,31,60,61,70,99,100,150};
    for(unsigned i=0;i<sizeof(levels)/sizeof(*levels);i++){
        int n=levels[i],lit=n<0?0:n>100?10:(n+9)/10;
        for(int y=-1;y<=METER_H;y++){
            uint16_t guard[METER_W+2]={0};
            meter_row(guard+1,y,n);
            assert(!guard[0]&&!guard[METER_W+1]);
            if(y==51&&n<0)assert(guard[10]==lcd_rgb(255,255,255));
            if(y>=3&&y<=93&&(y-3)%10==0&&n>=0){
                int step=10-(y-3)/10;
                uint16_t ink=lit<4?lcd_rgb(255,48,25):lit<7?lcd_rgb(255,196,42):lcd_rgb(77,255,69);
                assert(guard[10]==(step<=lit?ink:lcd_rgb(90,90,90)));
            }
        }
    }
    enum { PAGES=17 };
    if(out)fprintf(out,"P6\n320 %d\n255\n",172*PAGES);
    for(int v=0;v<PAGES;v++)for(int y=0;y<172;y++){
        uint16_t *row=line+1;
        lcd_info_t info={.channel=v==3?"R8":v==1?"B3":v==7?"E2":"B1",.mhz=v==3?5917:v==1?5771:v==7?5685:5733,
            .scan=v==1,.wide=v==3,.sd=v!=3,.seen={255,255,3,0,0,0},.hits={0,8,0,0,0,0},.present=true,.boot=v==4,.page=v>4?(v==7?SCREEN_MANUAL:v-4):0,
            .item=ITEM_AUTO,.automatic=true,.meter=true,.value=4};
        if(v==16){
            // Synthetic view of both side panels. Preserve the centre picture.
            for(int x=0;x<320;x++)row[x]=x>=45&&x<275?lcd_rgb(58,58,58):0;
            detail_row(row,y,&info,"NTSC");
            meter_row(row+287,y-35,83);
            for(int x=45;x<275;x++)assert(row[x]==lcd_rgb(58,58,58));
        }else if(v)search_row(row,y,&info);
        else pattern_row(row,y,0,0,true);
        if(v==1&&y==82){
            assert(row[37]==lcd_rgb(29,139,73));
            assert(row[62]==lcd_rgb(255,255,255));
            assert(row[65]==lcd_rgb(94,255,93));
            assert(row[81]==0);
        }
        if(v==2||v==6||v==7)
            for(int x=0;x<320;x++)assert(row[x]!=lcd_rgb(94,255,93));
        assert(line[0]==0&&line[321]==0);
        if(y==78&&!v)assert(row[33]==0xf8&&row[70]==0xe007&&row[110]==0x1f00);
        if(out) for(int x=0;x<320;x++){
            unsigned c=__builtin_bswap16(row[x]);
            fputc(c>>11<<3,out);fputc(((c>>5)&63)<<2,out);fputc((c&31)<<3,out);
        }
    }
    if(out)fclose(out);
    // Every page and menu row stays inside the panel and differs between the languages.
    for(unsigned page=SCREEN_MENU;page<=SCREEN_NO_CARD;page++)for(unsigned item=0;item<(page==SCREEN_MENU?ITEMS:1);item++){
        unsigned changed=0;
        for(int y=0;y<172;y++){
            uint16_t rows[2][322]={0};
            for(int english=0;english<2;english++){
                lcd_info_t info={.channel="B1",.mhz=5733,.page=page,.item=item,.present=true,.english=english};
                search_row(rows[english]+1,y,&info);
                assert(rows[english][0]==0&&rows[english][321]==0);
            }
            changed+=memcmp(rows[0],rows[1],sizeof rows[0])!=0;
        }
        assert(changed);
    }
    puts("ok   LCD packing, border guards, BOOT, 48-cell scan, manual mode, both languages, indicator thresholds and margins");
}

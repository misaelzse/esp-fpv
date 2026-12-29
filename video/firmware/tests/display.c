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
    if(out)fprintf(out,"P6\n320 688\n255\n");
    for(int v=0;v<4;v++)for(int y=0;y<172;y++){
        uint16_t *row=line+1;
        if(v)search_row(row,y,&(lcd_info_t){.channel=v==3?"R8":"B1",.mhz=v==3?5917:5733,
            .scan=v==1,.wide=v==3,.sd=v!=3,.progress=42});
        else pattern_row(row,y,0,0);
        assert(line[0]==0&&line[321]==0);
        if(y==78&&!v)assert(row[33]==0xf8&&row[70]==0xe007&&row[110]==0x1f00);
        if(out) for(int x=0;x<320;x++){
            unsigned c=__builtin_bswap16(row[x]);
            fputc(c>>11<<3,out);fputc(((c>>5)&63)<<2,out);fputc((c&31)<<3,out);
        }
    }
    if(out)fclose(out);
    puts("ok   LCD packing, border guards, BOOT debounce/hold/wrap");
}

// SPDX-License-Identifier: GPL-3.0-only
#include "lcd_media.h"
#include <string.h>

bool media_number(const char *text,unsigned max,unsigned *out)
{
    if(!text||!*text||!out)return false;
    unsigned value=0;
    for(unsigned i=0;text[i];i++){
        unsigned d=(unsigned)(text[i]-'0');
        if(i>=8||d>9||d>max||value>(max-d)/10)return false;
        value=value*10+d;
    }
    *out=value;return true;
}

bool media_read_request(const char *text,unsigned *id,unsigned *at)
{
    if(!text||strlen(text)<7||text[5]!=' ')return false;
    char no[6]={0};
    memcpy(no,text,5);
    return media_number(no,99999,id)&&*id&&media_number(text+6,30000000,at)&&
           *at%MEDIA_REQUEST==0;
}

static void hex8(char *p,uint32_t value)
{
    for(int i=7;i>=0;i--){p[i]="0123456789abcdef"[value&15];value>>=4;}
}

// CRC-32/ISO-HDLC on the identity, offset, total and raw sector. A bad or
// missing line can be discarded without losing the framing of later messages.
static uint32_t crc_step(uint32_t v,const uint8_t *data,unsigned n)
{
    static const uint32_t tab[16]={
        0x00000000,0x1db71064,0x3b6e20c8,0x26d930ac,0x76dc4190,0x6b6b51f4,0x4db26158,0x5005713c,
        0xedb88320,0xf00f9344,0xd6d6a3e8,0xcb61b38c,0x9b64c2b0,0x86d3d2d4,0xa00ae278,0xbdbdf21c
    };
    while(n--){
        v^=*data++;
        v=(v>>4)^tab[v&15];v=(v>>4)^tab[v&15];
    }
    return v;
}

unsigned media_line(char *dst,char kind,unsigned id,unsigned offset,unsigned total,
                    const uint8_t *data,unsigned n)
{
    static const char base[]="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    if(!dst||!data||(kind!='F'&&kind!='V')||!n||n>MEDIA_SLICE||
       offset>=total||offset%MEDIA_SLICE||n>total-offset||
       (n<MEDIA_SLICE&&n!=total-offset))return 0;
    _Static_assert(49+4*((MEDIA_SLICE+2)/3)<=MEDIA_LINE,"media line size");
    memcpy(dst,"\nLCD_DATA ",10);
    char *p=dst+10;
    p[0]=kind;p[1]=' ';hex8(p+2,id);p[10]=' ';hex8(p+11,offset);
    p[19]=' ';hex8(p+20,total);p[28]=' ';
    uint32_t crc=crc_step(UINT32_MAX,(const uint8_t*)p,28);
    hex8(p+29,~crc_step(crc,data,n));p[37]=' ';p+=38;
    for(unsigned i=0;i<n;i+=3){
        unsigned a=data[i],b=i+1<n?data[i+1]:0,c=i+2<n?data[i+2]:0;
        *p++=base[a>>2];*p++=base[((a&3)<<4)|(b>>4)];
        *p++=i+1<n?base[((b&15)<<2)|(c>>6)]:'=';
        *p++=i+2<n?base[c&63]:'=';
    }
    *p++='\n';
    return p-dst;
}

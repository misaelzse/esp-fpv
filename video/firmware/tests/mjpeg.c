// SPDX-License-Identifier: GPL-3.0-only
#include "frame_jpeg.h"
#include "lcd_rows.h"
#include <stdio.h>
#include <assert.h>
#include <stdlib.h>
#include <string.h>

int main(int argc,char **argv)
{
    uint8_t pages[JPEG_PAGES][JPEG_SPARE],gray[240*8],tint[80],header[512];
    jpeg_t j={0};
    for(unsigned i=0;i<JPEG_PAGES;i++)j.page[i]=pages[i];
    FILE *f=argc>1?fopen(argv[1],"wb"):NULL;
    if(f)fwrite(header,1,512,f);
    uint32_t seed=7;
    unsigned len=0,count=0,peak=0;
    for(unsigned i=0;i<160;i++){
        jpeg_begin(&j);
        for(unsigned y=0;y<AVI_H;y+=8){
            for(unsigned k=0;k<8;k++)
                demo_row(gray+k*240,tint+(k/4)*40,240,y+k,i);
            if(i>=120){
                for(unsigned k=0;k<sizeof gray;k++){
                    seed=seed*1664525u+1013904223u;
                    gray[k]=i<140?seed>>24:((k%3==0||k/240%3==0)?255:0);
                }
                for(unsigned k=0;k<80;k++)tint[k]=(uint8_t)(seed+k*23);
            }
            jpeg_strip(&j,gray,tint,i>=60&&i<120?0:3);
        }
        unsigned size=jpeg_end(&j);
        assert(size>0&&size<=AVI_MAX_FRAME&&size%512==0);
        assert(get32(pages[0]+4)==size-8&&!memcmp(pages[0],"00dc",4));
        assert(pages[0][8]==255&&pages[0][9]==216&&pages[size/512-1][511]==217);
        if(size>peak)peak=size;
        if(i>=120)continue;
        *index_at(&j,i)=size/512;
        if(f)for(unsigned k=0;k<size/512;k++)assert(fwrite(pages[k],1,512,f)==512);
        len+=size;count++;
    }
    avi_header(header,count,len,count*100,true);
    assert(get32(header+48)==count&&get32(header+504)==len+4);
    if(f){
        uint8_t part[16];
        memcpy(part,"idx1",4);le32(part+4,count*16);fwrite(part,1,8,f);
        unsigned off=0;
        for(unsigned k=0;k<count;k++){
            unsigned size=*index_at(&j,k)*512;
            avi_index(part,size,off);
            fwrite(part,1,16,f);
            off+=size;
        }
        assert(off==len&&get32(header+4)+8==(unsigned)ftell(f));
        fseek(f,0,SEEK_SET);fwrite(header,1,512,f);fclose(f);
    }
    jpeg_begin(&j);
    assert(jpeg_end(&j)==0);
    printf("ok   MJPEG %u live bytes, max %u incl noise, %u AVI frames with index\n",len,peak,count);
}

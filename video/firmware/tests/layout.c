// SPDX-License-Identifier: GPL-3.0-only
#include "lcd_rows.h"
#include "drawing.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

int main(void)
{
    assert(field_due(0,0,false,true,0));
    assert(!field_due(1,0,true,false,0));
    assert(!field_due(2,0,true,true,3));
    assert(field_due(3,0,true,true,1));
    assert(field_due(0,UINT32_MAX-1,true,false,4));
    assert(!field_due(0,UINT32_MAX,true,false,0));
    for(int h=1;h<=8;h++)for(unsigned mask=0;mask<(1u<<h);mask++){
        for(int i=0;i<h;i++){
            int match=nearest_line(mask,i,h);
            if(!mask){assert(match==-1);continue;}
            assert(match>=0&&match<h&&(mask&(1u<<match)));
            for(int j=0;j<h;j++)if(mask&(1u<<j)){
                assert(abs(i-match)<=abs(i-j));
                if(abs(i-match)==abs(i-j))assert(match<=j);
            }
        }
    }
    lcd_layout_t p;
    assert(!layout_make(&p,500,false,0));
    color_setup();
    uint16_t pixels[322];
    uint8_t tint[40],gray[320];
    for(unsigned h=240;h<=288;h+=48)for(unsigned wide=0;wide<2;wide++){
        int used[288]={0};
        for(unsigned phase=0;phase<2;phase++){
            assert(field_start_ok(0,h,wide));
            assert(!field_start_ok(h/2,h,wide));
            assert(!field_start_ok(0,144,wide));
            assert(field_start_ok(34,240,true)&&!field_start_ok(37,240,true));
            assert(!field_start_ok(3,240,false));
            assert(layout_make(&p,h,wide,phase));
            assert(p.width%2==0 && p.width+2*p.x==320);
            assert(p.pixels==(wide?320:229));
            int last=-1;
            for(int i=0;i<288;i++)if(p.row[i]>=0){
                assert(i<(int)h&&p.row[i]==last+1);
                used[i]++;last++;
                if(wide&&h==240)assert(i==34+last);
            }
            assert(last==171);
            assert(p.column[0]==0&&p.column[p.pixels-1]==p.source-1);
            for(int i=1;i<p.pixels;i++)assert(p.column[i]>p.column[i-1]);
            for(int y=0;y<VIEW_HEIGHT;y++){
                uint8_t sample[322],cells[42];
                sample[0]=cells[0]=0xaa;
                sample[1+p.source]=cells[41]=0xbb;
                demo_row(sample+1,cells+1,p.source,y,y*127);
                assert(sample[0]==0xaa&&cells[0]==0xaa);
                assert(sample[1+p.source]==0xbb&&cells[41]==0xbb);
                assert(sample[1+(y*127*3)%(p.source-8)]==255);
            }
            pixels[0]=0xdead;pixels[p.width+1]=0xbeef;
            for(int c=0;c<256;c++){
                memset(tint,c,sizeof tint);
                for(int i=0;i<320;i++)gray[i]=i%256;
                video_row(pixels+1,&p,gray,tint);
                assert(pixels[0]==0xdead&&pixels[p.width+1]==0xbeef);
                for(unsigned x=0;x<p.pixels;x++){
                    int y=gray[p.column[x]],cb=(c>>4)-8,cr=(c&15)-8;
                    int r=y+(358*cr+8)/16,g=y-(88*cb+182*cr+8)/16,b=y+(452*cb+8)/16;
                    if(y<9||y>246){r=g=b=y;}
                    r=r<0?0:r>255?255:r;
                    g=g<0?0:g>255?255:g;
                    b=b<0?0:b>255?255:b;
                    assert(pixels[x+1]==lcd_rgb(r,g,b));
                }
                if(c==0x88){
                    uint16_t neutral[320];
                    video_row(neutral,&p,gray,NULL);
                    assert(!memcmp(neutral,pixels+1,2*p.width));
                }
            }
        }
        if(!wide) for(unsigned i=0;i<h;i++)assert(used[i]>0);
    }
    puts("ok   LCD 4:3 and cropped PAL/NTSC, alternating fields and RGB565");
}

// SPDX-License-Identifier: GPL-3.0-only
#include "lcd_rows.h"
#include "drawing.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

int main(void)
{
    for(unsigned mask=0;mask<256;mask++)for(unsigned start=0;start<8;start+=4){
        unsigned before=mask&((1u<<start)-1u),count=0;
        for(unsigned i=start;i<start+4;i++)if(mask&(1u<<i)){
            // Never probe again after success. On failure, retry once even if
            // the first or second row was unavailable. The groups are independent.
            assert(!try_color_row(i,before,1u<<(start/4),false));
            assert(try_color_row(i,before,0,false)==(count<2));
            assert(try_color_row(i,before,1u<<(1u-start/4),false)==(count<2));
            assert(try_color_row(i,before,0,true));
            assert(!try_color_row(i,before,1u<<(start/4),true));
            before|=1u<<i;
            count++;
        }
    }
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
    assert(!layout_make(&p,500,false));
    color_setup();
    uint16_t pixels[322];
    uint8_t tint[40],gray[320];
    for(unsigned h=240;h<=288;h+=48)for(unsigned wide=0;wide<2;wide++){
        int16_t reference[MAX_LINES];
        for(unsigned visit=0;visit<2;visit++){
            assert(field_start_ok(0,h,wide));
            assert(!field_start_ok(h/2,h,wide));
            assert(!field_start_ok(0,144,wide));
            assert(field_start_ok(34,240,true)&&!field_start_ok(37,240,true));
            assert(!field_start_ok(3,240,false));
            assert(layout_make(&p,h,wide));
            if(!visit)memcpy(reference,p.row,sizeof reference);
            else assert(!memcmp(reference,p.row,sizeof reference));
            assert(p.width%2==0 && p.width+2*p.x==320);
            assert(p.pixels==(wide?320:229));
            int last=-1;
            for(int i=0;i<288;i++)if(p.row[i]>=0){
                assert(i<(int)h&&p.row[i]==last+1);
                last++;
                if(!wide)assert(abs((2*i+1)*172-(2*last+1)*(int)h)<=172);
                if(wide&&h==240)assert(i==34+last);
            }
            assert(last==171);
            if(!wide){
                assert(!p.column[0].left&&p.column[FIT_PIXELS-1].left==238);
                assert(p.end[COLOR_GROUPS-1]==FIT_PIXELS);
                for(int i=0;i<FIT_PIXELS;i++){
                    assert(p.column[i].left<239&&p.column[i].weight<=16);
                    if(i)assert(p.column[i].left>p.column[i-1].left);
                }
                // Every possible column of a white stroke must contribute.
                for(unsigned col=0;col<240;col++){
                    memset(gray,0,sizeof gray);gray[col]=255;
                    video_row(pixels,&p,gray,NULL);
                    unsigned peak=0;
                    for(unsigned x=0;x<p.pixels;x++){
                        unsigned green=(__builtin_bswap16(pixels[x])>>5)&63;
                        if(green>peak)peak=green;
                    }
                    assert(peak>=27);
                }
            }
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
                    int y=gray[x],cb=(c>>4)-8,cr=(c&15)-8;
                    if(!wide){
                        int left=((2*x+1)*240-229)/458;
                        int w=(((2*x+1)*240-229)%458*16+229)/458;
                        y=(gray[left]*(16-w)+gray[left+1]*w+8)/16;
                    }
                    int dr=358*cr,dg=88*cb+182*cr,db=452*cb;
                    dr=(dr+(dr<0?-8:8))/16;
                    dg=-(dg+(dg<0?-8:8))/16;
                    db=(db+(db<0?-8:8))/16;
                    if(y<24||y>231){
                        int w=y<24?y-8:247-y;
                        if(w<0)w=0;
                        dr=(int)floor(dr*w/16.0+0.5);
                        dg=(int)floor(dg*w/16.0+0.5);
                        db=(int)floor(db*w/16.0+0.5);
                    }
                    int r=y+dr,g=y+dg,b=y+db;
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
    }
    puts("ok   LCD 4:3 and cropped PAL/NTSC, stable OSD, all 240 columns and RGB565");
}

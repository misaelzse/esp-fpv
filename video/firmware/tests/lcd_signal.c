// SPDX-License-Identifier: GPL-3.0-only
// Decode the line identifier and the eight luma steps again from the panel
// pixels. The test does not run the panel diagnostic or substitute any rows.
#include "check.h"
#include "made_video.h"
#include "lcd_rows.h"
#include <string.h>

static double square(const uint16_t *pixels,unsigned width,unsigned k)
{
    unsigned center=(2*k+1)*width/32;
    unsigned sum=0;
    for(unsigned x=center-3;x<=center+3;x++){
        unsigned rgb=__builtin_bswap16(pixels[x]);
        sum+=(rgb>>5)&63u;
    }
    return sum*100.0/(7*63);
}

static void run(const made_standard_t *standard,bool wide)
{
    vc_source_t source=made_start(standard,31,MADE_GAIN,true);
    vc_config_t config;
    vc_default_config(&config);
    vc_tracker_t t;
    vc_tracker_init(&t,&source,&config);
    lcd_layout_t layout;
    uint8_t gray[320],color[40];
    uint16_t pixels[320];
    unsigned rows=0,miss=0,wrong=0,burst=0,recovered=0,lost=0;
    unsigned valid=0,colored=0;
    int16_t reference[MAX_LINES];
    bool have=false,field_color=false;
    unsigned stable=0;
    uint32_t previous=0;
    bool started=false;
    double error=0;
    uint32_t field=UINT32_MAX,slept=UINT32_MAX;
    bool active=false;
    while(made_now_us<(standard==&made_ntsc?1040000:260000)){
        int line=vc_next_line(&t);
        if(line>=0){
            if(t.field!=field){
                field=t.field;
                CHECK(vc_height(&t)==(standard==&made_ntsc?240:288));
                active=field_due(field,previous,started,wide,0)&&field_start_ok(line,vc_height(&t),wide);
                if(active){
                    previous=field;
                    started=true;
                    field_color=false;
                    if(!layout_make(&layout,vc_height(&t),wide))break;
                    if(t.interlaced){
                        if(have){
                            CHECK(!memcmp(reference,layout.row,sizeof layout.row));
                            stable++;
                        }
                        memcpy(reference,layout.row,sizeof layout.row);
                        have=true;
                    }
                }
            }
            if(active&&line<layout.height&&layout.row[line]>=0){
                unsigned i=layout.row[line]%8, cell=1u<<(i/4);
                if(!i)valid=colored=0;
                if(vc_row_fits(&t,t.at)&&vc_demod_row(&t,t.at,layout.source,false,gray)==0){
                    if(t.std==VC_STD_NTSC&&try_color_row(i,valid,colored,field_color)&&vc_color_line(&t,t.at,color)){
                        recovered+=!!(valid&(15u<<((i/4)*4)));
                        field_color=true;
                        colored|=cell;
                        burst++;
                    }
                    valid|=1u<<i;
                    if((i&3)==3&&!(colored&cell))lost++;
                    video_row(pixels,&layout,gray,(colored&cell)?color:NULL);
                    unsigned number=0;
                    for(unsigned k=0;k<8;k++)number=number*2+(square(pixels,layout.pixels,k)>50);
                    if(((number-standard->first)&255u)!=(line&255u))wrong++;
                    for(unsigned k=0;k<8;k++){
                        double d=square(pixels,layout.pixels,k+8)-100.0*k/7;
                        error+=d*d;
                    }
                    rows++;
                }else miss++;
            }
        }
        made_pass(0.5);
        double busy=made_now_us-made_rested_us;
        if((line<0&&line!=VC_NO_ROW)||(busy>500&&vc_may_sleep(&t,&slept)))
            made_now_us=made_rested_us=(floor(made_now_us/1000)+1)*1000;
        else if(busy>3000)made_rested_us=made_now_us+=400;
    }
    double rms=sqrt(error/(8*(rows?rows:1)));
    printf("LCD signal %s %s %u decoded, %u late, %u displaced, %u bursts, %.2f IRE RMS\n",
        standard==&made_ntsc?"NTSC":"PAL",wide?"wide":"fit",rows,miss,wrong,burst,rms);
    if(standard==&made_ntsc)
        printf("    %u stable grids, %u bursts recovered, %u groups without color\n",stable,recovered,lost);
    CHECK(stable>=2);
    if(standard==&made_ntsc)CHECK(recovered>0&&lost==0);
    CHECK(rows>=700);
    CHECK(wrong==0);
    CHECK(rms<3);
    CHECK(standard==&made_ntsc?burst>100:burst==0);
}
int main(void)
{
    color_setup();
    vc_init();
    run(&made_ntsc,false);run(&made_ntsc,true);
    run(&made_pal,false);run(&made_pal,true);
    return check_result("Synthetic FM through IQ, field tracking and the LCD pixels");
}

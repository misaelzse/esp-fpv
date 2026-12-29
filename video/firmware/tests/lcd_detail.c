// SPDX-License-Identifier: GPL-3.0-only
// Own chart through synthetic FM, IQ, field sync, the 4:3 scaler and RGB565.
// Move each white stroke through all possible vertical sampling positions.
#include "check.h"
#include "lcd_detail.h"
static double detail_chart(int line,double x);
#define MADE_ACTIVE_IRE detail_chart
#include "made_video.h"

static double detail_chart(int line,double x)
{
    if(line>=200)return line%5==0?96:4; // full-width impulse on dark
    int y=line%5;
    if(x<81)return y==(int)((x-1)/16)?96:4; // five one-line strokes
    if(x<113)return y==2||y==3?96:4;       // two-line stroke
    if(x<129)return y==2?4:96;             // black line on white
    if(x<145)return line<120?96:4;
    if(x<161)return 96;
    if(x<177)return 4;
    if(x<193)return 50;
    if(x<209)return x<201?4:96;
    return x<210+line/8?4:96;              // sloped edge
}

static bool white(const uint16_t *rgb,unsigned x)
{
    unsigned center=x*FIT_PIXELS/240,sum=0;
    for(unsigned i=center-3;i<=center+3;i++)sum+=(__builtin_bswap16(rgb[i])>>5)&63;
    return sum>7*30;
}

static void run(double noise)
{
    vc_source_t src=made_start(&made_ntsc,noise,MADE_GAIN,true);
    vc_config_t cfg;vc_default_config(&cfg);
    vc_tracker_t t;vc_tracker_init(&t,&src,&cfg);
    lcd_layout_t p;
    lcd_detail_t detail={.top=-1,.hole=-1};
    uint8_t gray[240],before[240];
    uint16_t rgb[240];
    uint32_t field=UINT32_MAX,last=0,slept=UINT32_MAX;
    bool active=false,started=false;
    unsigned holes=0,found=0,wrong=0,rows=0,wraps=0;
    while(made_now_us<400000){
        int line=vc_next_line(&t);
        if(line>=0){
            if(field!=t.field){
                field=t.field;detail.top=detail.hole=-1;
                active=field_due(field,last,started,false,0)&&field_start_ok(line,vc_height(&t),false);
                if(active){
                    started=true;last=field;
                    CHECK(layout_make(&p,vc_height(&t),false));
                }
            }
            if(active&&line<p.height){
                if(p.row[line]<0)detail_skip(&detail,line,t.at);
                else if(vc_row_fits(&t,t.at)&&!vc_demod_row(&t,t.at,p.source,false,gray)){
                    memcpy(before,gray,sizeof gray);
                    detail_apply(&detail,&t,&p,line,gray);
                    video_row(rgb,&p,gray,NULL);
                    rows++;
                    if(line>=2&&line<199&&p.row[line-1]<0){
                        unsigned x=9+16*((line-1)%5);
                        holes++;found+=white(rgb,x);
                        wraps+=((detail.at+387u)&src.mask)+VR_READ>src.mask+1u;
                    }
                    if(line>=200||line<2||p.row[line-1]>=0)wrong+=memcmp(gray,before,240)!=0;
                    else if(line<199)wrong+=memcmp(gray+81,before+81,159)!=0;
                }
            }
        }
        made_pass(.5);
        double busy=made_now_us-made_rested_us;
        if((line<0&&line!=VC_NO_ROW)||(busy>500&&vc_may_sleep(&t,&slept)))
            made_now_us=made_rested_us=(floor(made_now_us/1000)+1)*1000;
        else if(busy>3000)made_rested_us=made_now_us+=400;
    }
    printf("LCD detail %.0f dB: %u/%u strokes, %u wraps, %u changed control lines, %u source rows\n",
           noise,found,holes,wraps,wrong,rows);
    CHECK(rows>1500&&holes>450&&found*100u>=holes*99u&&wraps>10);
    CHECK(!wrong&&!t.n.overruns&&!t.n.lost);
}

int main(void)
{
    vc_init();color_setup();
    run(31);run(14);
    return check_result("LCD direct 4:3 thin white strokes and edge protection");
}

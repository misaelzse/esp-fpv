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
#include "lcd_art.h"

// The words of the row being drawn. One task owns the panel at a time.
static const lcd_label_t *words=labels[LCD_EN];
static const char *const *lines=plain_lines[LCD_EN];
static void language(bool english)
{
    words=labels[english?LCD_EN:LCD_ES];
    lines=plain_lines[english?LCD_EN:LCD_ES];
}

void pattern_row(uint16_t *r,int y,int test,int view,bool english)
{
    language(english);
    const uint16_t white=RGB(255,255,255),ice=RGB(255,196,42),dark=0;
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
    text_row(r,320,y,99,140,2,lines[test&1?LINE_frames:LINE_colors],white);
    text_row(r,320,y,235,140,2,view?lines[LINE_wide]:"4:3",ice);
}

static uint16_t white(unsigned a){return RGB(a,a,a);}
static uint16_t gold(unsigned a){return RGB(a,a*196/255,a*42/255);}

static void word(uint16_t *r,int y,int center,int middle,ui_word_t id,unsigned tone)
{
    const lcd_label_t *p=&words[id];
    int j=y-middle+(int)p->h/2;
    if(j<0||j>=(int)p->h)return;
    const uint8_t *mask=p->ink+j*((p->w+1)/2);
    int x=center-(int)p->w/2;
    for(int i=0;i<(int)p->w;i++){
        if(x+i<0||x+i>=320)continue;
        unsigned a=((mask[i/2]>>((i&1)?0:4))&15)*17;
        r[x+i]=tone==2?gold(255-a):tone==1?gold(a):white(a);
    }
}

static void brand(uint16_t *r,int y,bool large)
{
    int w=large?144:110,h=large?144:29;
    int j=y-(large?14:11);
    if(j<0||j>=h)return;
    const uint8_t *logo=large?art_splash:art_brand;
    memcpy(r+(large?88:28),logo+2*w*j,2*w);
}

static void pill(uint16_t *r,int y,int x,int top,int w,int h,uint16_t fill)
{
    static const uint8_t round[]={5,3,2,1,1,0};
    int i=y-top;
    if(i<0||i>=h)return;
    if(i>=h/2)i=h-1-i;
    int pad=i<6?round[i]:0;
    paint(r,x+pad,x+w-pad,fill);
}

static void dot(uint16_t *r,int y,int x,int cy)
{
    static const int width[]={3,3,2,1};
    int d=y>cy?y-cy:cy-y;
    if(d<4)paint(r,x-width[d],x+1+width[d],gold(255));
}

void detail_row(uint16_t *r,int y,const lcd_info_t *info,const char *standard)
{
    // The centre 230 pixels belong to the decoder. Keep both margins free
    // of writes from the video path, including the recorded JPEG frames.
    if(y<50||y>120)return;
    text_row(r,45,y,12,50,2,info->channel,gold(255));
    if(y>=71&&y<=77&&info->mhz>0&&info->mhz<=9999){
        char label[5];
        snprintf(label,sizeof label,"%04u",(unsigned)info->mhz%10000);
        text_row(r,45,y,11,71,1,label,white(255));
    }
    text_row(r,45,y,14,82,1,"MHZ",white(210));
    if(*standard){
        if(y==97)paint(r,11,34,white(100));
        text_row(r,45,y,strlen(standard)==3?14:11,106,1,standard,white(255));
    }
}

// Ten segments, dark surround and a printed cross on loss of lock.
// Negative means no video. This is the receiver's 0..100 relative scale.
void meter_row(uint16_t *r,int y,int strength)
{
    if(y<0||y>=METER_H)return;
    paint(r,0,METER_W,0);
    int pos=y-3;
    if(pos<0||pos>=96)return;
    if(strength<0){
        if(y>=45&&y<=57){
            int d=y>51?y-51:51-y;
            paint(r,8-d,11-d,white(255));
            paint(r,9+d,12+d,white(255));
            return;
        }
    }
    if(pos%10>5)return;
    int step=10-pos/10;
    int lit=strength>100?10:strength<0?0:(strength+9)/10;
    uint16_t color=lit<4?RGB(255,48,25):lit<7?gold(255):RGB(77,255,69);
    if(step<=lit)paint(r,3,17,color);
    else if(strength>=0||y<41||y>62)paint(r,3,17,white(90));
}

// The glass hides a different number of pixels at opposite corners. Keep
// a rounded inset keyline inside the mask, with controls inside that line.
static void bezel(uint16_t *r,int y)
{
    int j=(y>85?171-y:y)-6;
    if(j<0)return;
    static const uint8_t radius[27]={26,19,16,14,12,11,9,8,7,6,6,5,4,4,3,3,2,2,1,1,1,0,0,0,0,0,0};
    int x=7+(j<27?radius[j]:0);
    int end=j==0?160:j==1?160:j<29?9+radius[j-2]:9;
    uint16_t color=RGB(114,105,82);
    paint(r,x,end,color);paint(r,320-end,320-x,color);
}

static void splash(uint16_t *r,int y)
{
    // The two legends identify the project's separate radio and video paths.
    word(r,y,45,54,UI_radio,0);
    word(r,y,45,81,UI_low,1);
    word(r,y,45,107,UI_ghz,0);
    word(r,y,275,54,UI_video,0);
    word(r,y,275,81,UI_high,1);
    word(r,y,275,107,UI_ghz,0);
    pill(r,y,18,127,66,24,gold(255));
    word(r,y,51,139,UI_badge,2);
}

static int channel_index(const char *name)
{
    const char *bands="RABEFL";
    const char *p=name&&*name?strchr(bands,*name):NULL;
    if(!p||name[1]<'1'||name[1]>'8')return -1;
    return (p-bands)*8+name[1]-'1';
}

static void scan_grid(uint16_t *r,int y,const lcd_info_t *info,int channel)
{
    if(y<42||y>128)return;
    const uint16_t green=RGB(94,255,93);
    for(int i=0;i<8;i++){
        const char label[2]={(char)('1'+i),0};
        text_row(r,320,y,39+13*i,43,1,label,channel>=0&&i==channel%8?green:white(219));
    }
    int b=(y-53)/12;
    if(y<53||b>5)return;
    const char label[2]={"RABEFL"[b],0};
    bool selected=channel>=0&&channel/8==b;
    text_row(r,320,y,23,54+12*b,1,label,selected?green:white(239));
    int dy=(y-53)%12;
    for(int i=0;i<8;i++){
        int x=37+13*i;
        bool active=selected&&channel%8==i;
        bool seen=info->seen[b]&(1<<i);
        bool hit=info->hits[b]&(1<<i);
        if(active){
            if(dy>10)continue;
            paint(r,x-1,x+11,white(255));
            if(dy>0&&dy<10)paint(r,x,x+10,0);
            if(dy>1&&dy<9)paint(r,x+1,x+9,green);
        }else if(dy>=1&&dy<=9){
            paint(r,x,x+10,hit?green:seen?RGB(29,139,73):white(105));
            if(!seen&&dy>1&&dy<9)paint(r,x+1,x+9,0);
            if(hit&&dy>=4&&dy<=6)paint(r,x+3,x+7,0);
        }
    }
}

static void tuning(uint16_t *r,int y,const lcd_info_t *info)
{
    int index=channel_index(info->channel);
    if(!info->scan||info->page==SCREEN_MANUAL){
        if(index>=0){
            word(r,y,53,77,(ui_word_t)(UI_full10+index/8),1);
            word(r,y,82,77,(ui_word_t)(UI_full0+1+index%8),1);
        }
        int f=info->mhz;
        if(f<0||f>9999)f=0;
        for(int k=3;k>=0;k--){
            word(r,y,130+k*26,77,(ui_word_t)(UI_full0+f%10),0);
            f/=10;
        }
        word(r,y,256,85,UI_mhz,0);
        word(r,y,160,115,info->page==SCREEN_MANUAL?UI_listen:info->pause?UI_paused:UI_quiet,0);
        return;
    }
    scan_grid(r,y,info,index);
    if(y>=45&&y<125)paint(r,144,145,white(83));
    // The badge, frequency and state share the same 136 px column.
    const int center=218;
    pill(r,y,151,50,45,32,gold(255));
    if(index>=0){
        word(r,y,165,66,(ui_word_t)(UI_big10+index/8),2);
        word(r,y,182,66,(ui_word_t)(UI_big0+1+index%8),2);
    }
    int mhz=info->mhz;
    if(mhz<0||mhz>9999)mhz=0;
    for(int i=3;i>=0;--i){
        word(r,y,208+i*14,66,(ui_word_t)(UI_big0+mhz%10),0);
        mhz/=10;
    }
    word(r,y,272,70,UI_mhz_small,0);
    unsigned count=0;
    for(int i=0;i<6;i++)count+=__builtin_popcount(info->seen[i]);
    word(r,y,center,99,count==48?UI_review:UI_search,0);
    char progress[8];
    snprintf(progress,sizeof progress,"%02u/48",count%100);
    text_row(r,320,y,189,114,2,progress,gold(255));
}

static void hints(uint16_t *r,int y,ui_word_t a,ui_word_t b,ui_word_t c)
{
    dot(r,y,26,149);
    word(r,y,72,149,a,0);
    dot(r,y,121,149);dot(r,y,131,149);
    word(r,y,172,149,b,0);
    if(y>=147&&y<=151)paint(r,213,231,gold(255));
    word(r,y,265,149,c,0);
}

static void centered_row(uint16_t *r,int y,int top,const char *text,uint16_t ink)
{
    text_row(r,320,y,160-6*(int)strlen(text),top,2,text,ink);
}

static void options(uint16_t *r,int y,const lcd_info_t *info)
{
    static const ui_word_t names[]={UI_channel,UI_tune,UI_wide_label,UI_palette,UI_auto,UI_meter,UI_language,UI_save,UI_init,UI_back};
    unsigned n=info->item%ITEMS;
    word(r,y,260,25,UI_device,1);
    if(info->page==SCREEN_MENU){
        pill(r,y,14,51,292,42,gold(255));
        word(r,y,96,72,names[n],2);
        if(n==ITEM_CHANNEL)text_row(r,320,y,241,65,2,info->channel,0);
        else if(n==ITEM_SIZE)word(r,y,251,72,info->wide?UI_wide:UI_fit,2);
        else if(n==ITEM_COLOR)word(r,y,251,72,info->gray?UI_shade:UI_palette,2);
        else if(n==ITEM_METER)word(r,y,251,72,info->meter?UI_yes:UI_no,2);
        else if(n==ITEM_AUTO)word(r,y,251,72,info->automatic?UI_yes:UI_no,2);
        else if(n==ITEM_LANGUAGE)word(r,y,251,72,UI_language_name,2);
        else text_row(r,320,y,240,65,2,"OK",0);
        word(r,y,95,114,names[(n+1)%ITEMS],0);
        for(unsigned i=0;i<ITEMS;i++)if(y>=112&&y<=116)
            paint(r,198+11*i,206+11*i,i==n?gold(255):white(90));
        hints(r,y,UI_next,UI_back,UI_select);
        return;
    }
    if(info->page==SCREEN_MANUAL){
        tuning(r,y,info);
        hints(r,y,UI_channel,UI_band,UI_fix);
        return;
    }
    if(info->page==SCREEN_FILES){
        centered_row(r,y,58,lines[LINE_files],gold(255));
        centered_row(r,y,88,lines[LINE_read_only],white(255));
        word(r,y,164,141,UI_back,0);
        dot(r,y,124,141);
        return;
    }
    if(info->page==SCREEN_ERASE){
        word(r,y,160,61,UI_warn,1);
        word(r,y,160,91,UI_accept,0);
        text_row(r,320,y,135,109,2,"3 S",gold(255));
        word(r,y,160,146,UI_cancel,0);
        dot(r,y,109,146);
        return;
    }
    ui_word_t title=info->page==SCREEN_FORMATTING?UI_applying:info->page==SCREEN_CARD_READY?UI_formatted:
        info->page==SCREEN_PREFS?UI_saving:info->page==SCREEN_SAVED?UI_done:
        info->page==SCREEN_SAVING?UI_closing:info->page==SCREEN_NO_CARD?UI_restore:UI_error;
    word(r,y,160,80,title,1);
    if(info->page==SCREEN_FORMATTING||info->page==SCREEN_SAVING)word(r,y,160,111,UI_power,0);
    if(info->page==SCREEN_SAVED){
        char line[20];
        snprintf(line,sizeof line,"FPV%05u.AVI",info->value%100000);
        text_row(r,320,y,89,103,2,line,white(255));
    }
}

void search_row(uint16_t *r,int y,const lcd_info_t *info)
{
    language(info->english);
    paint(r,0,320,0);
    bezel(r,y);
    brand(r,y,info->boot);
    if(info->boot){splash(r,y);return;}
    if(info->page!=SCREEN_LIVE){options(r,y,info);return;}
    bool setup=!info->sd&&info->present;
    word(r,y,setup?221:190,27,setup?UI_prep:info->sd?UI_ok:UI_nosd,1);
    if(!setup)word(r,y,267,27,info->wide?UI_wide:UI_fit,0);
    tuning(r,y,info);
    if(info->scan&&info->meter)meter_row(r+290,y-34,-1);
    if(y>=133&&y<135){
        paint(r,22,info->scan?288:298,white(68));
        if(info->scan){
            unsigned count=0;
            for(int i=0;i<6;i++)count+=__builtin_popcount(info->seen[i]);
            paint(r,22,22+266*count/48,RGB(94,255,93));
        }
    }
    hints(r,y,info->scan?UI_stop:UI_tune,UI_menu,UI_manual);
}

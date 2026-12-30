// SPDX-License-Identifier: GPL-3.0-only
#include "receiver.h"
#include "rf.h"
#include "usb_port.h"
#include "lcd_receiver.h"
#include "lcd_stream.h"
#include "lcd_clip.h"
#include "lcd_media_tx.h"
#include "lcd_scan.h"
#include "panel.h"
#include "drawing.h"
#include "card_check.h"
#include "light.h"
#include "panel_ui.h"
#include "panel_protocol.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "esp_heap_caps.h"
#include "driver/gpio.h"
#include "driver/usb_serial_jtag.h"
#include <stdio.h>
#include <stdarg.h>
#include <string.h>

enum { HOLD_MS=650, FIRST_SEARCH_MS=7500, RETRY_MS=25000, TEST_MS=12000 };
static uint16_t *tile[2];
enum { REC_IDLE, REC_OPEN, REC_RUN, REC_CLOSE, REC_DONE, REC_FAIL };
static volatile unsigned rec,usb_mode;
static uint32_t usb_seen;
static volatile bool rec_test,muted;
static int link_level=-1;
sweep_t lcd_sweep;
static volatile unsigned displayed=16;
static volatile bool ready,wide,gray,paused,diagnostic,busy,automatic=true,meter=true,english=true;
static volatile uint32_t test_start,last_input,revision,drawn;
static uint32_t duration,challenge,requested_at;
static QueueHandle_t requests;
static panel_menu_t menu;
static uint8_t selected=16; // B1
static lcd_counts_t rate;
static uint32_t window_ms;
static uint32_t milliseconds(void){return (uint32_t)(esp_timer_get_time()/1000);}

bool lcd_storage_idle(void){return !busy&&rec==REC_IDLE&&usb_mode!=MEDIA_FILES;}
unsigned lcd_boot_channel(void){return selected;}

bool lcd_console_key(uint8_t c)
{
    static panel_parser_t parser;
    parser_event_t event=panel_byte(&parser,c);
    if(event==LEGACY){
        // A generic USB video probe must not take this display for an image source.
        if(c=='T'){printf("\nLCD_C5 v=1\n");return true;}
        return !lcd_storage_idle();
    }
    if(event==COMMAND){
        if(!ready||!requests||xQueueSend(requests,&parser.line,0)!=pdTRUE)
            printf("LCD_ACK cmd=LINE result=BUSY\n");
    }
    return true;
}

static bool confirmed(void)
{
    int64_t last=s_last_video_us,now=esp_timer_get_time();
    return !s_scan_active&&last>0&&now>=last&&now-last<1000*HOLD_MS;
}

static void refresh(void){last_input=milliseconds();revision++;}

static void show(unsigned page)
{
    panel_go(&menu,page,milliseconds());
    refresh();
}

static void background(bool clear,bool scan,bool crop,int freq)
{
    int64_t start=esp_timer_get_time();
    unsigned page=menu.page,index=selected%48;
    bool picking=page==SCREEN_MANUAL;
    char label[3]={"RABEFL"[index/8],(char)('1'+index%8),0};
    unsigned on_screen=ready?rf_channel_index():16;
    bool chooser=scan&&!picking;
    if(chooser){
        label[0]="RABEFL"[on_screen/8];label[1]=(char)('1'+on_screen%8);
    }
    lcd_info_t info={.channel=picking||chooser?label:ready?rf_channel()->name:"B1",
        .mhz=picking?rf_channel_freq(index):chooser?rf_channel_freq(on_screen):freq,
        .scan=scan,.wide=crop,.sd=sd_status.mounted,.pause=paused,
        .boot=!ready,.present=sd_status.repeated,.gray=gray,.automatic=automatic,.meter=meter,.english=english,
        .page=page,.item=menu.item,.value=clip_status().number};
    sweep_snapshot(&lcd_sweep,info.seen,info.hits);
    for(int y=0,n=0;y<LCD_HEIGHT;y+=LCD_ROWS,n++){
        const int lines=LCD_HEIGHT-y<LCD_ROWS?LCD_HEIGHT-y:LCD_ROWS;
        uint16_t *stripe=tile[n&1];
        if(clear){
            memset(stripe,0,lines*LCD_WIDTH*sizeof(*stripe));
            if(!crop&&meter&&!diagnostic){
                const char *standard=!s_detected_std_valid?"":s_detected_std==VIDEO_STD_PAL?"PAL":"NTSC";
                for(int i=0;i<lines;i++)detail_row(&stripe[i*LCD_WIDTH],y+i,&info,standard);
            }
        }
        else for(int i=0;i<lines;i++)search_row(&stripe[i*LCD_WIDTH],y+i,&info);
        ESP_ERROR_CHECK(lcd_push(0,y,LCD_WIDTH,lines,stripe));
    }
    ESP_ERROR_CHECK(lcd_finish());
    if(!clear&&!page)displayed=on_screen;
    duration=esp_timer_get_time()-start;
    lcd_light(true);
}

void lcd_receiver_init(void)
{
    ESP_ERROR_CHECK(lcd_start());
    for(int i=0;i<2;i++){
        tile[i]=heap_caps_malloc(LCD_WIDTH*LCD_ROWS*2,MALLOC_CAP_DMA|MALLOC_CAP_INTERNAL);
        ESP_ERROR_CHECK(tile[i]?ESP_OK:ESP_ERR_NO_MEM);
    }
    lcd_prefs_t saved;
    if(prefs_load(&saved)){
        wide=saved.wide;gray=saved.gray;automatic=saved.automatic;meter=saved.meter;english=saved.english;selected=saved.channel;
    }
    requests=xQueueCreate(3,sizeof(panel_line_t));
    ESP_ERROR_CHECK(requests?ESP_OK:ESP_ERR_NO_MEM);
    background(false,true,false,5733);
    (void)pixel_set(4,2,0);
    usb_video_print();
}

static void settle_record(void)
{
    if(rec!=REC_DONE&&rec!=REC_FAIL)return;
    bool valid=rec==REC_DONE;
    rec=REC_IDLE;
    show(valid?SCREEN_SAVED:SCREEN_CARD_ERROR);
}

static const char *record_request(bool start)
{
    if(start){
        if(!lcd_storage_idle()||s_scan_active||muted)return "BUSY";
        if(!sd_status.mounted){show(SCREEN_NO_CARD);return "NO_FS";}
        if(paused||(!diagnostic&&!confirmed()))return "NO_VIDEO";
        rec_test=diagnostic;
        show(SCREEN_LIVE);
        rec=REC_OPEN;
    }else{
        if(rec!=REC_RUN)return "IDLE";
        rec=REC_CLOSE;
    }
    uint32_t now=milliseconds();
    while((rec==REC_OPEN||rec==REC_CLOSE)&&milliseconds()-now<5000)
        vTaskDelay(pdMS_TO_TICKS(10));
    bool ok=rec==(start?REC_RUN:REC_DONE);
    const char *reply=ok?"OK":rec==REC_FAIL?"WRITE":"PENDING";
    settle_record();
    return reply;
}

static void service_file(void)
{
    if(rec==REC_OPEN){
        stream_quiet();
        if((rec_test?diagnostic:confirmed())&&clip_start(milliseconds(),rec_test))
            rec=REC_RUN;
        else rec=REC_FAIL;
    }
    if(rec==REC_RUN&&(stream_write_error()||s_scan_active||rec_test!=diagnostic||
        (!rec_test&&!confirmed())||milliseconds()-clip_status().started>2500+clip_status().elapsed))
        rec=REC_CLOSE;
    if(rec!=REC_CLOSE)return;
    bool error=stream_write_error();
    stream_quiet();
    // No more pictures can reach the writer while the index is sealed.
    panel_go(&menu,SCREEN_SAVING,milliseconds());
    background(false,false,false,rf_channel()->freq_mhz);
    rec=clip_finish(milliseconds())&&!error?REC_DONE:REC_FAIL;
}

static void paint_task(void *ctx)
{
    (void)ctx;
    unsigned current=UINT32_MAX;
    int mhz=-1;
    bool searching=false,stopped=false;
    for(;;){
        service_file();
        uint32_t version=revision;
        bool scan=s_scan_active;
        int freq=rf_channel()->freq_mhz;
        bool test=diagnostic&&!scan;
        bool manual=menu.page==SCREEN_MANUAL;
        bool live=(!menu.page||manual)&&!paused&&(test||confirmed());
        bool capture=rec==REC_RUN;
        bool mirror=usb_mode==MEDIA_VIDEO;
        bool crop=wide&&!capture&&!mirror;
        unsigned mode=(live?STREAM_ON:0)|(crop?STREAM_WIDE:0)|(test?STREAM_TEST:0)|(gray?STREAM_GRAY:0)|
            (mirror?STREAM_USB:0)|(manual?STREAM_MANUAL:0)|(capture?STREAM_RECORD:0)|(meter?STREAM_METER:0)|(test&&muted?STREAM_MUTE:0);
        if(version!=drawn||mode!=current||stopped!=paused||(!live&&!menu.page&&(searching!=scan||freq!=mhz))){
            stream_quiet();
            clip_preview(mirror?media_preview:NULL,capture);
            background(live,scan,crop,freq);
            if(stream_counts().faults)(void)pixel_set(5,0,0);
            else if(capture)(void)pixel_set(16,0,0);
            else if(test)(void)pixel_set(3,1,0);
            else if(live)(void)pixel_set(0,3,1);
            else (void)pixel_set(4,2,0);
            drawn=version;
            current=mode;
            stopped=paused;
            searching=scan;
            mhz=freq;
            if(live){stream_channel(manual?selected:rf_channel_index());stream_set(mode);}
        }
        stream_paint();
    }
}

static bool command(int key)
{
    if(s_scan_active||!s_commands||xQueueSend(s_commands,&key,0)!=pdTRUE)return false;
    last_input=milliseconds();
    return true;
}

static bool tune(unsigned n)
{
    if(n>=48||s_scan_active)return false;
    if(rf_channel_index()!=n){
        if(!command(CONTROL_CHANNEL_SET+(int)n))return false;
        uint32_t issued=milliseconds();
        while(rf_channel_index()!=n&&milliseconds()-issued<900)vTaskDelay(pdMS_TO_TICKS(5));
        if(rf_channel_index()!=n)return false;
    }
    selected=n;
    return true;
}

static bool scan_request(void)
{
    if(!command('s'))return false;
    diagnostic=paused=false;
    return true;
}

static bool cancel_scan(unsigned channel)
{
    if(!sweep_cancel(&lcd_sweep,channel))return false;
    // Hold until the user resumes searching. Do not modify the saved profile.
    selected=channel;
    automatic=false;
    last_input=milliseconds();
    return true;
}

static lcd_prefs_t current_prefs(void)
{
    return (lcd_prefs_t){selected,wide,gray,automatic,meter,english};
}

static void apply(lcd_prefs_t p)
{
    wide=p.wide;gray=p.gray;automatic=p.automatic;meter=p.meter;english=p.english;
}

// On the native USB console printf may issue one write per character.
// A JPEG packet in the middle of a state beacon would split it into two
// invalid lines, even though every byte arrived. Queue the line atomically.
static void status_line(const char *format,...) __attribute__((format(printf,1,2)));
static void status_line(const char *format,...)
{
    va_list args;
    va_start(args,format);
    if(usb_port_is_open()){
        char line[448];
        int n=vsnprintf(line,sizeof line,format,args);
        if(n>0&&(unsigned)n<sizeof line&&media_status(line,(unsigned)n))usb_port_flush();
    }else vprintf(format,args);
    va_end(args);
}

// One bit per channel in each band. A candidate satisfies both analog
// confidence and carrier offset. It is not a confirmed video lock.
static void scan_map(void)
{
    uint8_t seen[6],hits[6];
    sweep_snapshot(&lcd_sweep,seen,hits);
    status_line("\nLCD_MAP seen=%02x%02x%02x%02x%02x%02x hits=%02x%02x%02x%02x%02x%02x\n",
           seen[0],seen[1],seen[2],seen[3],seen[4],seen[5],
           hits[0],hits[1],hits[2],hits[3],hits[4],hits[5]);
}
void lcd_step(void)
{
    status_line("\nLCD_STEP chan=%s mhz=%u\n",rf_channel()->name,rf_channel()->freq_mhz);
    scan_map();
}

static void state(void)
{
    unsigned fps=window_ms?rate.frames*10000/window_ms:0;
    clip_status_t file=clip_status();
    scan_map();
    status_line("\nLCD_STATE v=1 chan=%s mhz=%u wide=%u gray=%u auto=%u scan=%u sync=%u test=%u fps=%u.%u "
           "sd=%u fs=%u canfmt=%u busy=%u rec=%u sec=%u file=%u meter=%u signal=%d frames=%u mute=%u page=%u media=1 mode=%u sent=%u drops=%u\n",
        rf_channel()->name,rf_channel()->freq_mhz,wide,gray,automatic,
        s_scan_active,confirmed(),diagnostic,fps/10,fps%10,(unsigned)sd_status.mib,
        sd_status.format,sd_format_supported(),busy||rec==REC_OPEN||rec==REC_CLOSE,rec==REC_RUN,
        (unsigned)((file.open?milliseconds()-file.started:file.elapsed)/1000),(unsigned)file.number,
        meter,confirmed()&&!diagnostic?link_level:-1,(unsigned)file.frames,muted,menu.page,usb_mode,media_frame_count(),media_drop_count());
}

static const char *store_prefs(void)
{
    if(!sd_status.mounted){show(SCREEN_NO_CARD);return "NO_FS";}
    busy=true;
    bool ok=prefs_store(current_prefs());
    busy=false;
    show(ok?SCREEN_PREFS:SCREEN_CARD_ERROR);
    return ok?"OK":"WRITE";
}

static bool may_format(void)
{
    return sd_format_supported()&&!diagnostic&&!s_scan_active&&!confirmed()&&lcd_storage_idle();
}

static const char *format_card(void)
{
    if(!may_format()){show(SCREEN_CARD_ERROR);return "BUSY";}
    busy=true;
    challenge=0;
    show(SCREEN_FORMATTING);
    // The LCD must finish all SPI transfers before lending a DMA tile.
    uint32_t until=milliseconds();
    while(drawn!=revision&&milliseconds()-until<1200)vTaskDelay(pdMS_TO_TICKS(10));
    bool ok=false;
    if(drawn==revision&&receiver_pause("FAT32")){
        ok=sd_make_fat32((uint8_t*)tile[0]);
        receiver_resume();
    }
    if(ok){
        lcd_prefs_t unused;
        (void)prefs_load(&unused);
    }
    show(ok?SCREEN_CARD_READY:SCREEN_CARD_ERROR);
    busy=false;
    return ok?"OK":"FORMAT";
}

static void media_control(void)
{
    media_close();
    usb_mode=MEDIA_CONTROL;
    if(menu.page==SCREEN_FILES)show(SCREEN_LIVE);
    else refresh();
}

static const char *select_mode(const char *arg)
{
    if(!arg)return "INVALID";
    if(!strcmp(arg,"CONTROL")){
        if(usb_mode!=MEDIA_CONTROL)media_control();
        return "OK";
    }
    bool files=!strcmp(arg,"FILES");
    if(!files&&strcmp(arg,"VIDEO"))return "INVALID";
    if(busy||rec!=REC_IDLE||menu.page==SCREEN_ERASE||menu.page==SCREEN_FORMATTING||
        menu.page==SCREEN_SAVING||paused||(files&&diagnostic))return "BUSY";
    if(files&&!sd_status.mounted)return "NO_FS";
    if(!usb_port_open())return "MEMORY";
    if(files&&s_scan_active){
        // Hold the last selected channel, preserving the user's auto setting.
        (void)sweep_cancel(&lcd_sweep,selected);
        uint32_t start=milliseconds();
        while(s_scan_active&&milliseconds()-start<1600)vTaskDelay(pdMS_TO_TICKS(5));
        if(s_scan_active)return "BUSY";
    }
    media_close();
    usb_mode=files?MEDIA_FILES:MEDIA_VIDEO;
    show(files?SCREEN_FILES:SCREEN_LIVE);
    if(files){
        uint32_t start=milliseconds();
        while(drawn!=revision&&milliseconds()-start<1300)vTaskDelay(pdMS_TO_TICKS(5));
        if(drawn!=revision||!sd_same_card()){media_control();return "CARD";}
    }
    usb_seen=milliseconds();
    return "OK";
}

static const char *file_command(const char *name,const char *arg)
{
    unsigned id,offset;
    usb_seen=milliseconds();
    if(!strcmp(name,"LIST")){
        if(!media_number(arg,65535,&offset))return "INVALID";
        media_page_t page;
        if(!media_list(offset,media_item,&page))return "CARD";
        char line[96];
        int n=snprintf(line,sizeof line,"\nLCD_LIST count=%u next=%u ignored=%u\n",page.count,page.cursor,page.ignored);
        return n>0&&(unsigned)n<sizeof line&&media_send(line,(unsigned)n)?"OK":"LINK";
    }
    if(!strcmp(name,"READ")){
        if(!media_read_request(arg,&id,&offset))return "INVALID";
        return media_read(id,offset,media_send);
    }
    if(!strcmp(name,"CLOSE")&&!arg){media_close();return "OK";}
    return "BUSY";
}

static const char *execute(const char *name,const char *arg)
{
    if(!strcmp(name,"GET")&&!arg)return "OK";
    if(!strcmp(name,"KEEP")&&!arg&&usb_mode!=MEDIA_CONTROL){
        usb_seen=milliseconds();
        return "OK";
    }
    if(!strcmp(name,"MODE")){challenge=0;return select_mode(arg);}
    if(usb_mode==MEDIA_FILES)return file_command(name,arg);
    if(!strcmp(name,"ERASE")){
        uint32_t token=challenge;
        challenge=0;
        if(!arg||!erase_valid(arg,token,milliseconds()-requested_at))return "DENIED";
        return format_card();
    }
    challenge=0;
    if(!strcmp(name,"STOP")&&!arg)return record_request(false);
    if(!lcd_storage_idle())return "BUSY";
    if(!strcmp(name,"START")&&!arg)return menu.page?"BUSY":record_request(true);
    if(!strcmp(name,"TEST")&&!arg){
        if(confirmed()||s_scan_active||diagnostic)return "BUSY";
        show(SCREEN_LIVE);
        usb_video_toggle_test();return "OK";
    }
    if(!strcmp(name,"MUTE")&&arg&&(!strcmp(arg,"1")||!strcmp(arg,"0"))){
        if(!diagnostic)return "BUSY";
        muted=*arg=='1';return "OK";
    }
    if(!strcmp(name,"CHECK")&&!arg)return sd_same_card()?"OK":"CARD";
    if(!strcmp(name,"PREPARE")&&!arg){
        if(usb_mode!=MEDIA_CONTROL)return "BUSY";
        if(!may_format())return "BUSY";
        requested_at=milliseconds();
        challenge=esp_random()|1u;
        status_line("\nLCD_CONFIRM token=%08X mib=%u\n",(unsigned)challenge,(unsigned)sd_status.mib);
        return "OK";
    }
    if(!strcmp(name,"CANCEL")){
        unsigned target=displayed;
        if(arg){
            const char *bands="RABEFL",*band=strchr(bands,*arg);
            if(strlen(arg)!=2||!band||arg[1]<'1'||arg[1]>'8')return "INVALID";
            target=(unsigned)(band-bands)*8+arg[1]-'1';
        }
        return cancel_scan(target)?"OK":"IDLE";
    }
    if(!strcmp(name,"SCAN")&&!arg){
        if(!scan_request())return "BUSY";
        show(SCREEN_LIVE);return "OK";
    }
    if(!strcmp(name,"SET")||!strcmp(name,"SAVE")){
        lcd_prefs_t p={.english=english};
        if(!arg||!parse_prefs(arg,&p))return "INVALID";
        bool save=!strcmp(name,"SAVE");
        if(save&&!sd_status.mounted)return "NO_FS";
        if(!tune(p.channel))return "BUSY";
        apply(p);
        paused=diagnostic=false;
        show(SCREEN_LIVE);
        return save?store_prefs():"OK";
    }
    return "INVALID";
}

static void receive(panel_line_t *line)
{
    char *name=line->body,*arg=strchr(name,' ');
    if(arg)*arg++=0;
    const char *result=execute(name,arg);
    if(usb_port_is_open()){
        char ack[92];
        int n=snprintf(ack,sizeof ack,"\nLCD_ACK cmd=%.10s result=%s\n",name,result);
        if(n>0&&(unsigned)n<sizeof ack)(void)media_send(ack,(unsigned)n);
        usb_port_flush();
    }else printf("\nLCD_ACK cmd=%.10s result=%s\n",name,result);
    if(strcmp(name,"KEEP")&&strcmp(name,"READ")&&strcmp(name,"LIST")&&strcmp(name,"CLOSE"))state();
}

static void physical(gesture_t *g,uint32_t now)
{
    static bool consumed,pressed_on_grid,start_video,start_record;
    static unsigned start_page;
    static unsigned anchor;
    bool down=!gpio_get_level(28);
    if(down&&!g->key.raw){
        anchor=displayed;
        start_page=menu.page;
        start_record=rec!=REC_IDLE;
        start_video=confirmed()||diagnostic;
        pressed_on_grid=s_scan_active&&!menu.page&&lcd_storage_idle();
    }
    bool previous=g->key.down;
    press_t key=gesture_read(g,down,now,menu.page==SCREEN_ERASE);
    if(!previous&&g->key.down&&(pressed_on_grid||s_scan_active)&&!menu.page&&lcd_storage_idle()){
        // Stop on the debounced down edge. Waiting for a 350 ms double
        // tap timeout would move the tuner by another two or three channels.
        // If the sweep finished in the 28 ms debounce interval, still consume
        // this tap. A new video lock must never turn Stop into Record.
        consumed=true;
        if(!cancel_scan(anchor)&&!s_scan_active){
            automatic=false;
            (void)tune(anchor);
        }
    }
    if(usb_mode==MEDIA_FILES){
        if(key==PRESS_SINGLE&&start_page==SCREEN_FILES)media_control();
        return;
    }
    bool from_grid=consumed;
    if(consumed&&key!=PRESS_NONE){
        consumed=false;
        if(key==PRESS_SINGLE)return;
    }
    if(tap_stale(key,start_page,start_video,start_record,menu.page,confirmed()||diagnostic,rec!=REC_IDLE))return;
    lcd_prefs_t cfg=current_prefs();
    unsigned page=menu.page;
    operation_t op=panel_action(&menu,&cfg,key,!from_grid&&(confirmed()||diagnostic),rec!=REC_IDLE,!down&&!g->key.down,now);
    if(key==PRESS_NONE&&page==menu.page)return;
    challenge=0;
    if(op==DEVICE_RECORD){(void)record_request(rec==REC_IDLE);return;}
    if(rec!=REC_IDLE)return;
    apply(cfg);
    refresh();
    if(op==DEVICE_SCAN)scan_request();
    if(op==DEVICE_TUNE)(void)tune(cfg.channel);
    if(op==DEVICE_SAVE)(void)store_prefs();
    if(op==DEVICE_ERASE)(void)format_card();
}

static void status_task(void *ctx)
{
    (void)ctx;
    gesture_t key={0};
    uint32_t last=milliseconds(),idle=last,verify=0,bar=0;
    bool first=true,scanning=false;
    lcd_counts_t prev=stream_counts();
    for(;;){
        uint32_t now=milliseconds();
        settle_record();
        if(usb_mode!=MEDIA_CONTROL&&media_expired(now,usb_seen))media_control();
        if(challenge&&now-requested_at>20000)challenge=0;
        if(now-bar>=120){
            bar=now;
            int raw=s_signal_strength;
            if(!confirmed()||diagnostic)link_level=-1;
            else link_level=link_level<0?raw:(link_level*2+raw+1)/3;
            stream_signal(link_level);
        }
        panel_line_t line;
        if(xQueueReceive(requests,&line,0)==pdTRUE){receive(&line);now=milliseconds();}
        physical(&key,now);
        now=milliseconds();
        if(diagnostic&&(confirmed()||s_scan_active||now-test_start>=TEST_MS))diagnostic=false;
        if(!diagnostic)muted=false;
        // A transient false positive at the end of a scan must not strand
        // an unattended receiver on a silent channel.
        if(scanning&&!s_scan_active)verify=now;
        scanning=s_scan_active;
        if(!scanning&&verify&&usb_mode!=MEDIA_FILES){
            if(confirmed()){selected=rf_channel_index();verify=0;}
            else if(now-verify>1800&&tune(selected))verify=0;
        }
        if(!automatic||key.key.raw||key.key.down||key.pending||menu.page||challenge||!lcd_storage_idle()||paused||s_scan_active||
            confirmed()||diagnostic||now-last_input<1000){
            idle=now;
            if(s_scan_active)first=false;
        }else if(now-idle>=(first?FIRST_SEARCH_MS:RETRY_MS)){
            scan_request();
            idle=now;
            first=false;
        }
        if(now-last>=1200){
            // The bare console can truncate a scan step immediately after a
            // channel change. Use the same atomic lines as Video on a host.
            // A power supply with no USB traffic needs neither ring nor ISR.
            if(!usb_port_is_open()&&lcd_storage_idle()&&usb_serial_jtag_is_connected())
                (void)usb_port_open();
            lcd_counts_t cur=stream_counts();
            window_ms=now-last;
            rate=(lcd_counts_t){cur.frames-prev.frames,cur.rows-prev.rows,cur.attempts-prev.attempts,
                cur.missed-prev.missed,cur.stale-prev.stale,cur.full-prev.full,cur.overruns-prev.overruns,
                cur.faults-prev.faults,cur.color-prev.color,cur.repaired-prev.repaired,cur.deferred-prev.deferred};
            last=now;
            prev=cur;
            state();
            usb_video_print();
        }
        vTaskDelay(pdMS_TO_TICKS(10));
    }
}

void lcd_receiver_ready(void)
{
    usb_port_allow_reset(false);
    stream_init(tile[0],tile[1]);
    ready=true;
    ESP_ERROR_CHECK(xTaskCreate(paint_task,"lcd_spi",5120,NULL,3,NULL)==pdPASS?ESP_OK:ESP_ERR_NO_MEM);
    ESP_ERROR_CHECK(xTaskCreate(status_task,"lcd_state",5120,NULL,2,NULL)==pdPASS?ESP_OK:ESP_ERR_NO_MEM);
}

void usb_video_print(void)
{
    unsigned fps=window_ms?rate.frames*10000/window_ms:0;
    const media_info_t *m=&sd_status.media;
    if(!sd_status.mounted)
        status_line("\nLCD_SD first=%s count=%u partition=%s type=%u start=%u sectors=%u blank=%u checked=%u code=%x\n",
            volume_name(m->first),m->partitions,volume_name(m->partition),m->type,
            (unsigned)m->start,(unsigned)m->span,m->empty,m->checked,(unsigned)sd_status.result);
    status_line("\nLCD_RX ready=%u chan=%s freq=%u scan=%d sig=%d sync=%d on=%u wide=%u test=%u gray=%u "
           "ms=%u fps=%u.%u ok=%u target=%u rows=%u lost=%u stale=%u full=%u over=%u spi=%u color=%u fill=%u defer=%u "
           "sd=%u read=%u fs=%u mount=%u t_us=%u heap=%u min=%u\n",
        ready,rf_channel()->name,rf_channel()->freq_mhz,s_scan_active,s_signal_strength,confirmed(),
        stream_live(),wide,diagnostic,gray,(unsigned)window_ms,fps/10,fps%10,
        (unsigned)rate.frames,(unsigned)rate.attempts,(unsigned)rate.rows,(unsigned)rate.missed,
        (unsigned)rate.stale,(unsigned)rate.full,(unsigned)rate.overruns,(unsigned)rate.faults,
        (unsigned)rate.color,(unsigned)rate.repaired,(unsigned)rate.deferred,(unsigned)sd_status.mib,sd_status.repeated,sd_status.format,sd_status.mount_result,(unsigned)duration,
        (unsigned)esp_get_free_heap_size(),(unsigned)esp_get_minimum_free_heap_size());
}
void usb_video_start(void){}
bool usb_video_running(void){return stream_live();}
bool usb_video_showing(void){return stream_live();}
void usb_video_toggle(void){paused=!paused;diagnostic=false;last_input=milliseconds();}
void usb_video_next_size(void){wide=!wide;last_input=milliseconds();}
void usb_video_auto_size(void){wide=false;last_input=milliseconds();}
void usb_video_toggle_test(void)
{
    if(!ready||s_scan_active||confirmed()||!lcd_storage_idle()){printf("LCD_TEST busy\n");return;}
    paused=false;
    last_input=test_start=milliseconds();
    diagnostic=!diagnostic;
}
void usb_video_toggle_depth(void){gray=!gray;}
void usb_video_toggle_coded_lines(void){printf("LCD_ONLY\n");}
void usb_video_toggle_fine_lines(void){printf("LCD_ONLY\n");}
void usb_video_toggle_sample_lines(void){printf("LCD_ONLY\n");}

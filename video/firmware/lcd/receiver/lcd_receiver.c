// SPDX-License-Identifier: GPL-3.0-only
#include "receiver.h"
#include "rf.h"
#include "usb_port.h"
#include "lcd_receiver.h"
#include "lcd_stream.h"
#include "panel.h"
#include "drawing.h"
#include "card_check.h"
#include "light.h"
#include "key.h"
#include "esp_timer.h"
#include "esp_heap_caps.h"
#include "driver/gpio.h"
#include <stdio.h>
#include <string.h>

enum { HOLD_MS=650, FIRST_SEARCH_MS=7500, RETRY_MS=25000, TEST_MS=12000 };
static uint16_t *tile[2];
static volatile bool ready,wide,gray,paused,diagnostic;
static volatile uint32_t test_start,last_input;
static uint32_t duration;
static lcd_counts_t rate;
static uint32_t window_ms;
static uint32_t milliseconds(void){return (uint32_t)(esp_timer_get_time()/1000);}

static bool confirmed(void)
{
    int64_t last=s_last_video_us,now=esp_timer_get_time();
    return !s_scan_active&&last>0&&now>=last&&now-last<1000*HOLD_MS;
}

static void background(bool clear,bool scan,bool crop,int freq)
{
    int64_t start=esp_timer_get_time();
    const lcd_info_t info={.channel=ready?rf_channel()->name:"B1",.mhz=freq,
        .progress=scan?s_scan_progress:0,.scan=scan,.wide=crop,.sd=sd_status.repeated,.pause=paused};
    for(int y=0,n=0;y<LCD_HEIGHT;y+=LCD_ROWS,n++){
        const int lines=LCD_HEIGHT-y<LCD_ROWS?LCD_HEIGHT-y:LCD_ROWS;
        uint16_t *stripe=tile[n&1];
        if(clear)memset(stripe,0,lines*LCD_WIDTH*sizeof(*stripe));
        else for(int i=0;i<lines;i++)search_row(&stripe[i*LCD_WIDTH],y+i,&info);
        ESP_ERROR_CHECK(lcd_push(0,y,LCD_WIDTH,lines,stripe));
    }
    ESP_ERROR_CHECK(lcd_finish());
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
    background(false,true,false,5733);
    (void)pixel_set(0,1,3);
    usb_video_print();
}

static void paint_task(void *ctx)
{
    (void)ctx;
    unsigned current=UINT32_MAX;
    int mhz=-1;
    bool searching=false,stopped=false;
    for(;;){
        bool scan=s_scan_active;
        int freq=rf_channel()->freq_mhz;
        bool test=diagnostic&&!scan;
        bool live=!paused&&(test||confirmed());
        bool crop=wide;
        unsigned mode=(live?STREAM_ON:0)|(crop?STREAM_WIDE:0)|(test?STREAM_TEST:0)|(gray?STREAM_GRAY:0);
        if(mode!=current||stopped!=paused||(!live&&(searching!=scan||freq!=mhz))){
            stream_set(0);
            ESP_ERROR_CHECK(lcd_finish());
            background(live,scan,crop,freq);
            if(stream_counts().faults)(void)pixel_set(5,0,0);
            else if(test)(void)pixel_set(3,1,0);
            else if(live)(void)pixel_set(0,3,1);
            else (void)pixel_set(0,1,3);
            current=mode;
            stopped=paused;
            searching=scan;
            mhz=freq;
            if(live)stream_set(mode);
        }
        stream_paint();
    }
}

static void scan_request(void)
{
    if(s_scan_active)return;
    int c='s';
    if(xQueueSend(s_commands,&c,0)==pdTRUE)last_input=milliseconds();
}

static void status_task(void *ctx)
{
    (void)ctx;
    lcd_key_t key={0};
    uint32_t last=milliseconds(),idle=last;
    bool first=true;
    lcd_counts_t prev=stream_counts();
    for(;;){
        uint32_t now=milliseconds();
        action_t gesture=key_read(&key,!gpio_get_level(28),now);
        if(gesture==KEY_HOLD)usb_video_next_size();
        if(gesture==KEY_TAP){diagnostic=false;paused=false;scan_request();}
        if(diagnostic&&(s_scan_active||now-test_start>=TEST_MS))diagnostic=false;
        if(paused||s_scan_active||confirmed()||diagnostic||now-last_input<1000){
            idle=now;
            if(s_scan_active)first=false;
        }else if(now-idle>=(first?FIRST_SEARCH_MS:RETRY_MS)){
            scan_request();
            idle=now;
            first=false;
        }
        if(now-last>=1200){
            lcd_counts_t cur=stream_counts();
            window_ms=now-last;
            rate=(lcd_counts_t){cur.frames-prev.frames,cur.rows-prev.rows,cur.attempts-prev.attempts,
                cur.missed-prev.missed,cur.stale-prev.stale,cur.full-prev.full,cur.overruns-prev.overruns,
                cur.faults-prev.faults,cur.color-prev.color,cur.repaired-prev.repaired,cur.deferred-prev.deferred};
            last=now;
            prev=cur;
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
    ESP_ERROR_CHECK(xTaskCreate(paint_task,"lcd_spi",4096,NULL,3,NULL)==pdPASS?ESP_OK:ESP_ERR_NO_MEM);
    ESP_ERROR_CHECK(xTaskCreate(status_task,"lcd_state",4096,NULL,2,NULL)==pdPASS?ESP_OK:ESP_ERR_NO_MEM);
}

void usb_video_print(void)
{
    unsigned fps=window_ms?rate.frames*10000/window_ms:0;
    printf("LCD_RX ready=%u chan=%s freq=%u scan=%d sig=%d sync=%d on=%u wide=%u test=%u gray=%u "
           "ms=%u fps=%u.%u ok=%u target=%u rows=%u lost=%u stale=%u full=%u over=%u spi=%u color=%u fill=%u defer=%u "
           "sd=%u read=%u t_us=%u heap=%u min=%u\n",
        ready,rf_channel()->name,rf_channel()->freq_mhz,s_scan_active,s_signal_strength,confirmed(),
        stream_live(),wide,diagnostic,gray,(unsigned)window_ms,fps/10,fps%10,
        (unsigned)rate.frames,(unsigned)rate.attempts,(unsigned)rate.rows,(unsigned)rate.missed,
        (unsigned)rate.stale,(unsigned)rate.full,(unsigned)rate.overruns,(unsigned)rate.faults,
        (unsigned)rate.color,(unsigned)rate.repaired,(unsigned)rate.deferred,(unsigned)sd_status.mib,sd_status.repeated,(unsigned)duration,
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
    if(!ready||s_scan_active){printf("LCD_TEST busy\n");return;}
    paused=false;
    last_input=test_start=milliseconds();
    diagnostic=!diagnostic;
}
void usb_video_toggle_depth(void){gray=!gray;}
void usb_video_toggle_coded_lines(void){printf("LCD_ONLY\n");}
void usb_video_toggle_fine_lines(void){printf("LCD_ONLY\n");}
void usb_video_toggle_sample_lines(void){printf("LCD_ONLY\n");}

// SPDX-License-Identifier: GPL-3.0-only
#include "receiver.h"
#include "rf.h"
#include "usb_port.h"
#include "lcd_receiver.h"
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

static bool wide;
static volatile bool active;
static uint16_t *tile[2];
static bool ready;
static uint32_t duration;

static void show_search(bool scan)
{
    int64_t start=esp_timer_get_time();
    for(int y=0,n=0;y<LCD_HEIGHT;y+=LCD_ROWS,n++){
        const int lines=LCD_HEIGHT-y<LCD_ROWS?LCD_HEIGHT-y:LCD_ROWS;
        uint16_t *stripe=tile[n&1];
        for(int i=0;i<lines;i++)search_row(&stripe[i*LCD_WIDTH],y+i,ready?rf_channel()->freq_mhz:5733,scan,wide);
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
    show_search(true);
    (void)pixel_set(0,1,3);
    usb_video_print();
}
static void status_task(void *ctx)
{
    (void)ctx;
    lcd_key_t key={0};
    uint32_t last=0;
    for(;;){
        uint32_t now=esp_timer_get_time()/1000;
        action_t gesture=key_read(&key,!gpio_get_level(28),now);
        if(gesture==KEY_HOLD)usb_video_next_size();
        if(gesture==KEY_TAP&&!s_scan_active){int c='s';(void)xQueueSend(s_commands,&c,0);}
        if(now-last>=1500){last=now;usb_video_print();}
        vTaskDelay(pdMS_TO_TICKS(10));
    }
}
void lcd_receiver_ready(void)
{
    ready=true;
    usb_port_allow_reset(false);
    ESP_ERROR_CHECK(xTaskCreate(status_task,"lcd_state",4096,NULL,2,NULL)==pdPASS?ESP_OK:ESP_ERR_NO_MEM);
}
void usb_video_print(void)
{
    printf("LCD_RX stage=%u chan=%s freq=%u scan=%d sd=%lu read=%d t_us=%lu heap=%lu min=%lu\n",
        ready,rf_channel()->name,rf_channel()->freq_mhz,s_scan_active,(unsigned long)sd_status.mib,sd_status.repeated,
        (unsigned long)duration,(unsigned long)esp_get_free_heap_size(),(unsigned long)esp_get_minimum_free_heap_size());
}
void usb_video_start(void){}
bool usb_video_running(void){return active;}
bool usb_video_showing(void){return false;}
void usb_video_toggle(void){active=!active;}
void usb_video_next_size(void){wide=!wide;show_search(s_scan_active);}
void usb_video_auto_size(void){if(wide)usb_video_next_size();}
void usb_video_toggle_test(void){}
void usb_video_toggle_depth(void){}
void usb_video_toggle_coded_lines(void){}
void usb_video_toggle_fine_lines(void){}
void usb_video_toggle_sample_lines(void){}

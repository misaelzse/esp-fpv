// SPDX-License-Identifier: GPL-3.0-only
#include "panel.h"
#include "drawing.h"
#include "card_check.h"
#include "hal/usb_serial_jtag_ll.h"
#include "key.h"
#include "light.h"
#include "driver/gpio.h"
#include "esp_heap_caps.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "soc/lp_aon_reg.h"
#include "soc/soc.h"
#include <stdio.h>
#include <unistd.h>
#include <fcntl.h>

static uint16_t *tiles[2];
static unsigned sent;
static bool wide, turned;
static int pattern;
static esp_err_t led;
static unsigned duration;

static void paint_card(void)
{
    int64_t start=esp_timer_get_time();
    for(int y=0,n=0;y<LCD_HEIGHT;y+=LCD_ROWS,n++) {
        int count=LCD_HEIGHT-y > LCD_ROWS ? LCD_ROWS : LCD_HEIGHT-y;
        uint16_t *stripe=tiles[n&1];
        for(int i=0;i<count;i++){
            uint16_t *row=&stripe[i*LCD_WIDTH];
            if(pattern==2)search_row(row,y+i,&(lcd_info_t){.channel="B1",.mhz=5733,.scan=true,.wide=wide,.sd=sd_status.repeated,.english=true,.seen={255,255}});
            else {
                pattern_row(row,y+i,pattern,wide,true);
                if(y+i>=136 && y+i<158){
                    for(int j=80;j<230;j++) row[j]=lcd_rgb(6,16,29);
                    char label[32];
                    if(sd_status.found)snprintf(label,sizeof label,sd_status.repeated?"SD %lu MIB":"SD %lu -",(unsigned long)sd_status.mib);
                    else snprintf(label,sizeof label,"SD --");
                    text_row(row,320,y+i,86,140,2,label,sd_status.repeated?lcd_rgb(66,242,179):lcd_rgb(255,190,78));
                }
            }
        }
        ESP_ERROR_CHECK(lcd_push(0,y,LCD_WIDTH,count,stripe));
    }
    ESP_ERROR_CHECK(lcd_finish());
    duration=(unsigned)(esp_timer_get_time()-start);
    sent++;
}
static void report(void)
{
    printf("SD found=%u MiB=%lu read_twice=%u status=%s\n",sd_status.found,(unsigned long)sd_status.mib,sd_status.repeated,esp_err_to_name(sd_status.result));
    printf("LCD_CARD v3 320x172 seq=%u page=%d wide=%d turn=%d key=%d rgb=%s draw_us=%u free=%lu\n",
        sent,pattern,wide,turned,gpio_get_level(28),esp_err_to_name(led),duration,
        (unsigned long)esp_get_free_heap_size());
    fflush(stdout);
}
void app_main(void)
{
    gpio_set_direction(10,GPIO_MODE_OUTPUT);
    lcd_light(false);
    setvbuf(stdout,NULL,_IONBF,0);
#ifndef CONFIG_VFS_SUPPORT_IO
#error "LCD status needs a console transport"
#endif

    const gpio_config_t pin={.pin_bit_mask=1ULL<<28,.mode=GPIO_MODE_INPUT,.pull_up_en=GPIO_PULLUP_ENABLE};
    ESP_ERROR_CHECK(gpio_config(&pin));
    ESP_ERROR_CHECK(lcd_start());
    for(int i=0;i<2;i++){
        tiles[i]=heap_caps_malloc(LCD_WIDTH*LCD_ROWS*2,MALLOC_CAP_DMA|MALLOC_CAP_INTERNAL);
        ESP_ERROR_CHECK(tiles[i]?ESP_OK:ESP_ERR_NO_MEM);
    }
    paint_card();
    lcd_light(true);
    led=pixel_set(0,0,3);
    report();
    lcd_key_t key={0};
    uint32_t last=0;
    for(;;){
        uint32_t now=(uint32_t)(esp_timer_get_time()/1000);
        action_t a=key_read(&key,!gpio_get_level(28),now);
        char c=0;
        if(usb_serial_jtag_ll_read_rxfifo((uint8_t *)&c,1)<1)c=0;
        if(c==96) {
            puts("LCD_CARD download_boot=requested");
            vTaskDelay(pdMS_TO_TICKS(60));
            REG_SET_FIELD(LP_AON_SYS_CFG_REG,LP_AON_FORCE_DOWNLOAD_BOOT,1u);
            esp_restart();
        }
        if(c=='s') a=KEY_TAP;
        if(c=='l') a=KEY_HOLD;
        if(a==KEY_TAP)pattern=(pattern+1)%3;
        if(a==KEY_HOLD)wide=!wide;
        if(c=='o'){turned=!turned;ESP_ERROR_CHECK(lcd_orient(turned));}
        if(c=='r'){wide=false;pattern=0;}
        if(a!=KEY_IDLE||c=='o'||c=='r'){
            led=pixel_set(wide?3:0,pattern==1?4:0,pattern==0?3:0);
            paint_card();
            report();
        }
        if(c=='t'){
            int64_t begin=esp_timer_get_time();
            for(int k=0;k<20;k++)paint_card();
            printf("LCD_PERF count=20 total_us=%lu\n",(unsigned long)(esp_timer_get_time()-begin));
        }
        if(c=='?'||now-last>=1500){report();last=now;}
        vTaskDelay(pdMS_TO_TICKS(8));
    }
}

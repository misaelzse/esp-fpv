// SPDX-License-Identifier: GPL-3.0-only
#include "lcd_media_tx.h"
#include "usb_port.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include <stdio.h>
#include <stdatomic.h>

static atomic_uint sent,missed;
unsigned media_frame_count(void){return atomic_load(&sent);}
unsigned media_drop_count(void){return atomic_load(&missed);}

// The endpoint ring accepts either a full line or no bytes. Never keep a
// detached USB host on the critical path of picture capture or the SD writer.
static bool enqueue(const char *line,unsigned length,int64_t until)
{
    if(!usb_port_is_open())return false;
    do {
        if(usb_port_write((const uint8_t*)line,length))return true;
        usb_port_flush();
        if(esp_timer_get_time()>=until)return false;
        vTaskDelay(1);
    }while(esp_timer_get_time()<until);
    return false;
}

// A missing host may drop a periodic beacon. Keep the key debouncer
// responsive even when each scan step sends both a channel and a map.
bool media_status(const char *line,unsigned length)
{
    return enqueue(line,length,esp_timer_get_time()+4000);
}

bool media_send(const char *line,unsigned length)
{
    return enqueue(line,length,esp_timer_get_time()+100000);
}

bool media_item(media_item_t item)
{
    char line[104];
    int n=snprintf(line,sizeof line,"\nLCD_FILE id=%05u size=%u frames=%u ms=%u\n",
        item.id,item.size,item.frames,item.ms);
    return n>0&&(unsigned)n<sizeof line&&media_send(line,(unsigned)n);
}

void media_preview(const jpeg_t *jpg,unsigned length)
{
    static unsigned sequence;
    static bool stalled;
    char line[MEDIA_LINE];
    if(!jpg||!length||length>AVI_MAX_FRAME||length%MEDIA_SLICE){
        atomic_fetch_add(&missed,1);
        return;
    }
    unsigned id=++sequence;
    int64_t deadline=esp_timer_get_time()+18000;
    for(unsigned i=0;i<length;i+=MEDIA_SLICE){
        unsigned n=media_line(line,'V',id,i,length,jpg->page[i/MEDIA_SLICE],MEDIA_SLICE);
        // After one timed-out picture, probe only once per frame until
        // the computer is reading again. Never block every SD frame.
        if(!n||!enqueue(line,n,stalled?0:deadline)){
            stalled=true;
            atomic_fetch_add(&missed,1);
            return;
        }
        stalled=false;
    }
    usb_port_flush();
    atomic_fetch_add(&sent,1);
}

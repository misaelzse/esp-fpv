// SPDX-License-Identifier: GPL-3.0-only
// A host can vanish while USB-C still powers the panel. No real USB calls.
#include "lcd_media_tx.h"
#include "usb_port.h"
#include "made_usb.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static int64_t now,unblock;
static bool opened;
static unsigned sent,flushes;
static char last[MEDIA_LINE+1];

bool usb_port_is_open(void){return opened;}
int64_t esp_timer_get_time(void){return now;}
void vTaskDelay(TickType_t ticks){assert(ticks==1);now+=1000;}
void usb_port_flush(void){flushes++;}
bool usb_port_write(const uint8_t *b,size_t n)
{
    assert(b && n && n<=MEDIA_LINE);
    if(now<unblock)return false;
    memcpy(last,b,n);last[n]=0;
    sent++;
    return true;
}

int main(void)
{
    jpeg_t jpg={0};
    uint8_t data[JPEG_PAGES][JPEG_SPARE]={0};
    for(int i=0;i<JPEG_PAGES;i++)jpg.page[i]=data[i];
    assert(!media_status("x",1)&&!media_send("x",1)&&!now&&!flushes);
    opened=true;
    unblock=INT64_MAX;
    assert(!media_status("x",1)&&now==4000);
    assert(!media_send("x",1)&&now==104000);
    media_preview(&jpg,AVI_MAX_FRAME);
    assert(now==122000&&media_drop_count()==1);
    // Back pressure after the first timeout must not stall the panel.
    for(int i=0;i<100;i++)media_preview(&jpg,AVI_MAX_FRAME);
    assert(now==122000&&media_drop_count()==101&&!media_frame_count()&&!sent);
    unblock=now;
    media_preview(&jpg,AVI_MAX_FRAME);
    assert(media_frame_count()==1&&sent==JPEG_PAGES);
    assert(strstr(last,"\nLCD_DATA V 00000066 00002800 00002a00 ")==last);
    assert(last[strlen(last)-1]=='\n');
    media_preview(NULL,512);
    media_preview(&jpg,AVI_MAX_FRAME+512);
    media_preview(&jpg,511);
    media_preview(&jpg,0);
    assert(media_frame_count()==1&&media_drop_count()==105&&sent==JPEG_PAGES);
    unblock=now+3000;
    assert(media_status("all",3)&&!strcmp(last,"all")&&now==125000);
    assert(media_item((media_item_t){23,1048,1,50}));
    assert(!strcmp(last,"\nLCD_FILE id=00023 size=1048 frames=1 ms=50\n"));
    puts("ok   LCD USB backpressure, bounded waits, whole frames and recovery");
}

// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "drawing.h"
#include "gesture.h"
#include "lcd_settings.h"

typedef enum { DEVICE_NONE,DEVICE_SCAN,DEVICE_TUNE,DEVICE_SAVE,DEVICE_ERASE,DEVICE_RECORD } operation_t;
typedef struct {
    unsigned page,item;
    uint32_t since;
    bool released;
} panel_menu_t;

// A tap which starts without video must never secretly become a record
// request on release, or vice versa. Ignore stale taps across state changes.
static inline bool tap_stale(press_t key,unsigned start_page,bool start_video,bool start_record,
                             unsigned page,bool video,bool recording)
{
    if(key!=PRESS_SINGLE)return false;
    if(start_page!=page||start_record!=recording)return true;
    return page==SCREEN_LIVE&&!recording&&start_video!=video;
}

static inline void panel_go(panel_menu_t *m,unsigned page,uint32_t now)
{
    m->page=page;
    m->since=now;
    m->released=false;
}

static inline operation_t panel_action(panel_menu_t *m,lcd_prefs_t *cfg,press_t key,
        bool video,bool recording,bool released,uint32_t now)
{
    if(m->page==SCREEN_FORMATTING||m->page==SCREEN_SAVING||m->page==SCREEN_FILES)return DEVICE_NONE;
    if(released)m->released=true;
    uint32_t life=m->page==SCREEN_ERASE?10000:m->page>=SCREEN_CARD_READY?2200:30000;
    if(m->page&&m->page!=SCREEN_MANUAL&&now-m->since>life){panel_go(m,SCREEN_LIVE,now);return DEVICE_NONE;}
    if(key==PRESS_NONE)return DEVICE_NONE;
    m->since=now;
    if(m->page==SCREEN_ERASE){
        if(key==PRESS_CONFIRM&&m->released)return DEVICE_ERASE;
        if(key!=PRESS_CONFIRM)panel_go(m,SCREEN_LIVE,now);
        return DEVICE_NONE;
    }
    if(m->page>=SCREEN_CARD_READY){panel_go(m,SCREEN_LIVE,now);return DEVICE_NONE;}
    if(recording)return key==PRESS_SINGLE?DEVICE_RECORD:DEVICE_NONE;
    if(m->page==SCREEN_MANUAL){
        if(key==PRESS_SINGLE||key==PRESS_DOUBLE){
            cfg->channel=(cfg->channel+(key==PRESS_DOUBLE?8:1))%48;
            return DEVICE_TUNE;
        }
        if(key==PRESS_LONG)panel_go(m,SCREEN_LIVE,now);
        return DEVICE_NONE;
    }
    if(key==PRESS_DOUBLE){
        if(!m->page){m->item=0;panel_go(m,SCREEN_MENU,now);}
        else panel_go(m,SCREEN_LIVE,now);
        return DEVICE_NONE;
    }
    if(!m->page){
        if(key==PRESS_LONG){
            if(video)cfg->wide=!cfg->wide;
            else {cfg->automatic=false;panel_go(m,SCREEN_MANUAL,now);}
        }
        if(key==PRESS_SINGLE)return video?DEVICE_RECORD:DEVICE_SCAN;
        return DEVICE_NONE;
    }
    if(key==PRESS_SINGLE){m->item=(m->item+1)%ITEMS;return DEVICE_NONE;}
    if(key!=PRESS_LONG)return DEVICE_NONE;
    switch(m->item){
    case ITEM_CHANNEL:cfg->automatic=false;panel_go(m,SCREEN_MANUAL,now);break;
    case ITEM_SCAN:panel_go(m,SCREEN_LIVE,now);return DEVICE_SCAN;
    case ITEM_SIZE:cfg->wide=!cfg->wide;break;
    case ITEM_COLOR:cfg->gray=!cfg->gray;break;
    case ITEM_AUTO:cfg->automatic=!cfg->automatic;break;
    case ITEM_METER:cfg->meter=!cfg->meter;break;
    case ITEM_LANGUAGE:cfg->english=!cfg->english;break;
    case ITEM_SAVE:return DEVICE_SAVE;
    case ITEM_FORMAT:panel_go(m,SCREEN_ERASE,now);break;
    default:panel_go(m,SCREEN_LIVE,now);break;
    }
    return DEVICE_NONE;
}

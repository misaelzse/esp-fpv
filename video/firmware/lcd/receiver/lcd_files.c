// SPDX-License-Identifier: GPL-3.0-only
// Only the status task uses this reader, after the panel has entered Files.
// The reader is closed before any writer can become active again.
#include "lcd_media.h"
#include "lcd_clip.h"
#include "card_check.h"
#include "ff.h"
#include <stdio.h>
#include <string.h>

static FIL input;
static media_item_t active;
static _Alignas(4) uint8_t sector[MEDIA_SLICE];
static bool regular(const FILINFO *f)
{
    return !(f->fattrib&(AM_DIR|AM_SYS|AM_HID))&&f->fsize>=1048&&f->fsize<=30000000;
}

void media_close(void)
{
    if(active.id)(void)f_close(&input);
    active=(media_item_t){0};
}

static bool open_clip(unsigned id)
{
    media_close();
    if(!id||id>99999)return false;
    char name[22];
    snprintf(name,sizeof name,"%s/FPV%05u.AVI",sd_status.drive,id);
    FILINFO stat;
    if(f_stat(name,&stat)!=FR_OK||!regular(&stat)||f_open(&input,name,FA_READ)!=FR_OK)return false;
    UINT n=0;
    unsigned size=f_size(&input);
    bool ok=size==stat.fsize&&f_read(&input,sector,512,&n)==FR_OK&&n==512;
    unsigned frames=get32(sector+48),us=get32(sector+32);
    uint32_t len=get32(sector+504);
    // An incomplete header or a power-loss checkpoint has no final idx1.
    ok=ok&&frames&&frames<=CLIP_FRAMES&&us>=1000&&us<=10000000&&
        !memcmp(sector,"RIFF",4)&&get32(sector+4)==size-8&&
        !memcmp(sector+8,"AVI LIST",8)&&!memcmp(sector+108,"vidsMJPG",8)&&
        get32(sector+64)==AVI_W&&get32(sector+68)==AVI_H&&
        get32(sector+140)==frames&&get32(sector+44)==16&&
        !memcmp(sector+188,"MJPG",4)&&!memcmp(sector+508,"movi",4)&&
        len>=4+512*frames&&len<=4+AVI_MAX_FRAME*frames&&
        (len-4)%512==0&&508+len+8+16*frames==size;
    if(ok)ok=f_lseek(&input,508+len)==FR_OK&&f_read(&input,sector,8,&n)==FR_OK&&
        n==8&&!memcmp(sector,"idx1",4)&&get32(sector+4)==16*frames;
    if(!ok){(void)f_close(&input);return false;}
    active=(media_item_t){id,size,frames,(unsigned)(((uint64_t)us*frames+500)/1000)};
    return true;
}

static unsigned name_id(const char *name)
{
    if(strlen(name)!=12||memcmp(name,"FPV",3)||strcmp(name+8,".AVI"))return 0;
    char digits[6]={0};unsigned id;
    memcpy(digits,name+3,5);
    return media_number(digits,99999,&id)?id:0;
}

bool media_list(unsigned first,media_item_fn emit,media_page_t *result)
{
    media_close();
    if(!emit||!result||first>65535||!sd_status.mounted||!sd_same_card())return false;
    *result=(media_page_t){0};
    FF_DIR dir;
    FILINFO entry;
    char root[5]={sd_status.drive[0],':','/',0};
    if(f_opendir(&dir,root)!=FR_OK)return false;
    bool ok=true;
    for(unsigned i=0;i<65536;i++){
        if(f_readdir(&dir,&entry)!=FR_OK){ok=false;break;}
        if(!entry.fname[0])break;
        if(i<first)continue;
        // Limit candidate opens even on a card with many broken headers.
        if(i-first>=256 || result->ignored>=16){result->cursor=i;break;}
        unsigned id=name_id(entry.fname);
        if(!id||entry.fattrib&(AM_DIR|AM_SYS|AM_HID))continue;
        if(result->count==MEDIA_PAGE){result->cursor=i;break;}
        if(!regular(&entry)||!open_clip(id)){result->ignored++;continue;}
        media_item_t item=active;
        media_close();
        if(!emit(item)){ok=false;break;}
        result->count++;
    }
    return f_closedir(&dir)==FR_OK&&ok&&sd_same_card();
}

const char *media_read(unsigned id,unsigned offset,media_send_t emit)
{
    if(!id||id>99999||offset%MEDIA_REQUEST||!emit)return "INVALID";
    if(!sd_status.mounted||!sd_same_card()){media_close();return "CARD";}
    if(active.id!=id&&!open_clip(id))return "FILE";
    if(offset>=active.size){media_close();return "INVALID";}
    if(f_tell(&input)!=offset&&f_lseek(&input,offset)!=FR_OK){media_close();return "CARD";}
    unsigned end=offset+MEDIA_REQUEST;
    if(end>active.size)end=active.size;
    char line[MEDIA_LINE];
    while(offset<end){
        unsigned count=end-offset>MEDIA_SLICE?MEDIA_SLICE:end-offset;
        UINT n=0;
        if(f_tell(&input)!=offset||f_read(&input,sector,count,&n)!=FR_OK||n!=count){
            media_close();return "CARD";
        }
        unsigned length=media_line(line,'F',id,offset,active.size,sector,n);
        if(!length||!emit(line,length)){media_close();return "LINK";}
        offset+=n;
    }
    if(offset==active.size)media_close();
    return "OK";
}

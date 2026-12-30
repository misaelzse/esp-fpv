// SPDX-License-Identifier: GPL-3.0-only
// Slot rotation keeps a previous valid profile if power disappears during a save.
#include "lcd_settings.h"
#include "card_check.h"
#include "ff.h"
#include <string.h>
#include <stdio.h>

// Retain the four-byte profile layout. Existing cards turn the meter on and keep Spanish.
enum { FLAG_AUTOMATIC=1,FLAG_NO_METER=2,FLAG_ENGLISH=4,FLAGS_END=8 };
typedef struct {uint8_t channel,wide,gray,flags;} stored_prefs_t;
typedef struct {char stamp[8];uint32_t version;stored_prefs_t cfg;uint32_t guard;} record_t;
_Static_assert(sizeof(record_t)==20,"settings v1");
static lcd_prefs_t unpack(stored_prefs_t p)
{
    return (lcd_prefs_t){p.channel,p.wide,p.gray,p.flags&FLAG_AUTOMATIC,!(p.flags&FLAG_NO_METER),!!(p.flags&FLAG_ENGLISH)};
}
static const char stamp[8]={'E','S','P','F','P','V',1,0};
static int newest=-1;
static uint32_t last;
static uint32_t check(record_t *v)
{
    uint32_t n=5381;
    for(unsigned i=0;i<offsetof(record_t,guard);i++)n=(n*33u)^((uint8_t*)v)[i];
    return n;
}
static void path(char *buf,int slot)
{
    snprintf(buf,20,"%s/ESPFPV%c.CFG",sd_status.drive,'A'+slot);
}
static bool fetch(FIL *f,record_t *v)
{
    UINT n=0;
    return f_size(f)==sizeof(*v)&&f_read(f,v,sizeof(*v),&n)==FR_OK&&n==sizeof(*v)&&
        !memcmp(v->stamp,stamp,8)&&check(v)==v->guard&&v->cfg.flags<FLAGS_END&&prefs_valid(unpack(v->cfg));
}
bool prefs_load(lcd_prefs_t *cfg)
{
    newest=-1;last=0;
    if(!sd_status.mounted)return false;
    for(int i=0;i<2;i++){
        char buf[20];path(buf,i);
        FIL f;
        if(f_open(&f,buf,FA_READ)!=FR_OK)continue;
        record_t v;
        if(fetch(&f,&v)&&(newest<0||(int32_t)(v.version-last)>0)){
            *cfg=unpack(v.cfg);last=v.version;newest=i;
        }
        f_close(&f);
    }
    return newest>=0;
}
bool prefs_store(lcd_prefs_t cfg)
{
    if(!sd_status.mounted||!prefs_valid(cfg)||!sd_same_card())return false;
    int i=newest==0?1:0;
    char buf[20];path(buf,i);
    record_t v={.version=last+1,.cfg={cfg.channel,cfg.wide,cfg.gray,
        (cfg.automatic?FLAG_AUTOMATIC:0)|(cfg.meter?0:FLAG_NO_METER)|(cfg.english?FLAG_ENGLISH:0)}};
    memcpy(v.stamp,stamp,8);v.guard=check(&v);
    FIL f;
    FRESULT r=f_open(&f,buf,FA_WRITE|FA_CREATE_NEW);
    if(r==FR_EXIST){
        if(f_open(&f,buf,FA_READ|FA_WRITE)!=FR_OK)return false;
        record_t prior;
        // A matching 8.3 name alone is never permission to overwrite a file.
        if(!fetch(&f,&prior)||f_lseek(&f,0)!=FR_OK){f_close(&f);return false;}
    }else if(r!=FR_OK)return false;
    UINT n=0;
    bool ok=f_write(&f,&v,sizeof v,&n)==FR_OK&&n==sizeof v&&f_sync(&f)==FR_OK;
    ok=f_close(&f)==FR_OK&&ok;
    if(ok){last=v.version;newest=i;}
    return ok;
}

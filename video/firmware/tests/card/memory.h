// SPDX-License-Identifier: GPL-3.0-only
#pragma once
// Assert exclusive ownership of each open file, including the AVI index.
#include "card_check.h"
#include "ff.h"
#include "lcd_clip.h"
#include "lcd_settings.h"
#include "lcd_repair.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static file_t files[20];
static unsigned count,opens;
static bool short_write,bad_read,bad_sync,same=true;
sd_status_t sd_status={.mounted=true,.drive="0:"};
bool sd_same_card(void){return same;}
void sd_write_counters(void){}

FRESULT f_open(FIL *f,const char *path,unsigned mode)
{
    unsigned i;
    for(i=0;i<count;i++)if(!strcmp(path,files[i].name))break;
    if(i==count){
        if(!(mode&FA_CREATE_NEW))return FR_MISSING;
        assert(count<20 && strlen(path)<sizeof files[i].name);
        strcpy(files[count++].name,path);
    }else if(mode&FA_CREATE_NEW)return FR_EXIST;
    opens++;
    *f=(FIL){&files[i],0,mode};
    return FR_OK;
}
FRESULT f_lseek(FIL *f,unsigned target)
{
    assert(f->slot);
    if(target>f->slot->size)return FR_IO;
    f->cursor=target;
    return FR_OK;
}
FRESULT f_write(FIL *f,const void *p,unsigned n,UINT *done)
{
    file_t *s=f->slot;
    assert(s&&(f->mode&FA_WRITE)&&n>0);
    if(short_write){n--;short_write=false;}
    unsigned end=f->cursor+n;
    if(end>s->space){
        s->space=end*2;
        s->data=realloc(s->data,s->space);
        assert(s->data);
    }
    memcpy(s->data+f->cursor,p,n);
    f->cursor=end;
    if(end>s->size)s->size=end;
    *done=n;return FR_OK;
}
FRESULT f_read(FIL *f,void *p,unsigned n,UINT *done)
{
    file_t *s=f->slot;
    assert(s&&(f->mode&FA_READ));
    if(n>s->size-f->cursor)n=s->size-f->cursor;
    if(n)memcpy(p,s->data+f->cursor,n);
    if(bad_read&&f->cursor==512&&n==512)((uint8_t*)p)[0]^=1;
    f->cursor+=n;
    *done=n;return FR_OK;
}
FRESULT f_sync(FIL *f){assert(f->slot);return bad_sync?FR_IO:FR_OK;}
FRESULT f_close(FIL *f){assert(f->slot&&opens);f->slot=NULL;opens--;return FR_OK;}

static void check_index(const file_t *s,unsigned frames)
{
    const uint8_t *p=s->data;
    unsigned end=get32(p+504)+508,at=512;
    assert(s->size==get32(p+4)+8&&end+8+16*frames==s->size);
    assert(!memcmp(p+end,"idx1",4)&&get32(p+end+4)==16*frames&&get32(p+48)==frames);
    for(unsigned i=0;i<frames;i++){
        const uint8_t *e=p+end+8+16*i;
        assert(!memcmp(e,"00dc",4)&&!memcmp(p+at,e,4));
        assert(at==508+get32(e+8)&&get32(p+at+4)==get32(e+12));
        assert(at%512==0&&p[at+8]==255&&p[at+9]==216);
        at+=get32(e+12)+8;
        assert(at<=end&&p[at-2]==255&&p[at-1]==217);
    }
    assert(at==end);
}

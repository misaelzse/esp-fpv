// SPDX-License-Identifier: GPL-3.0-only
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

static bool frame(unsigned id)
{
    uint8_t gray[240*8];memset(gray,40+id%180,sizeof gray);
    for(unsigned y=0;y<AVI_H;y+=8)
        if(!clip_feed(id,y,gray,NULL,0,id*66))return false;
    return true;
}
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

int main(void)
{
    uint8_t lost[]={4,5,0,0,10,11,0,0};
    assert(fill_rows(lost,2,4,5,NULL)==2);
    assert(!memcmp(lost,(uint8_t[]){4,5,7,8,10,11,10,11},8));
    assert(!fill_rows(lost,2,4,0,NULL));

    lcd_prefs_t a={16,1,0,0,1},b={47,0,1,1,0},read={0};
    assert(!prefs_load(&read));
    assert(prefs_store(a)&&prefs_store(b));
    assert(prefs_load(&read)&&!memcmp(&read,&b,sizeof read));
    files[1].data[3]^=1;
    assert(prefs_load(&read)&&!memcmp(&read,&a,sizeof read));
    assert(!prefs_store(b)); // Never replace an unrecognized file.
    same=false;
    assert(!prefs_store(a)&&!clip_start(0,true));
    same=true;
    static uint8_t pages[JPEG_PAGES][JPEG_SPARE];
    assert(!clip_start(0,true));
    for(unsigned i=0;i<JPEG_PAGES;i++)clip_page(i,pages[i]);
    FIL occupied;UINT written;
    assert(f_open(&occupied,"0:/FPV00001.AVI",FA_WRITE|FA_CREATE_NEW)==FR_OK);
    assert(f_write(&occupied,"untouched",9,&written)==FR_OK&&f_close(&occupied)==FR_OK);
    assert(clip_start(0,true)&&clip_status().number==2);
    for(unsigned i=1;i<=83;i++)assert(frame(i));
    assert(clip_finish(83*66));
    check_index(files+3,83);
    assert(files[2].size==9&&!memcmp(files[2].data,"untouched",9));

    assert(clip_start(0,true));short_write=true;
    assert(!frame(1)&&!clip_finish(67)&&!opens);
    assert(clip_start(0,true)&&frame(1));bad_read=true;
    assert(!clip_finish(69)&&!opens);bad_read=false;
    bad_sync=true;assert(!clip_start(0,true)&&!opens);bad_sync=false;

    // One full segment, then another frame, verifying both sides of rollover.
    assert(clip_start(0,true));unsigned n=count;
    for(unsigned i=1;i<=CLIP_FRAMES;i++)assert(frame(i));
    assert(!clip_status().open&&count==n&&!opens);
    check_index(files+n-1,CLIP_FRAMES);
    assert(frame(CLIP_FRAMES+1)&&count==n+1);
    assert(clip_finish(CLIP_FRAMES*66+150)&&!opens);
    check_index(files+n,1);
    for(unsigned i=0;i<count;i++)free(files[i].data);
    puts("ok   card, profiles, bad sectors, file protection, MJPEG index and rollover");
}

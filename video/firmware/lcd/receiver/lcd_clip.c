// SPDX-License-Identifier: GPL-3.0-only
#include "lcd_clip.h"
#include "card_check.h"
#include "ff.h"
#include <stdio.h>

static jpeg_t jpg;
static FIL avi;
static volatile clip_status_t stats;
static char path[24];
static uint32_t last_sync,sequence,next_id=1,hash;
static bool diagnostic,failed;
static unsigned expected;
static clip_preview_t preview;
static bool preview_only;

void clip_preview(clip_preview_t send,bool recording)
{
    // Called by the panel task only, between generations of the stream.
    preview=send;
    preview_only=send&&!recording;
    expected=0;
}

clip_status_t clip_status(void){return stats;}
void clip_page(unsigned n,uint8_t *p){if(n<JPEG_PAGES)jpg.page[n]=p;}

static uint32_t checksum(uint32_t n,const uint8_t *data)
{
    for(unsigned i=0;i<512;i++)n=(n^data[i])*16777619u;
    return n;
}

static bool put_bytes(const uint8_t *p,unsigned length)
{
    UINT n=0;
    return f_write(&avi,p,length,&n)==FR_OK&&n==length;
}

static bool sync_header(uint32_t elapsed,bool final)
{
    uint8_t *p=jpg.page[0];
    avi_header(p,stats.frames,stats.bytes,elapsed,final);
    FSIZE_t end=f_tell(&avi);
    if(f_lseek(&avi,0)!=FR_OK||!put_bytes(p,512)||f_sync(&avi)!=FR_OK)return false;
    return final||(f_lseek(&avi,end)==FR_OK&&f_tell(&avi)==end);
}

bool clip_start(uint32_t now,bool test)
{
    if(stats.open||!sd_status.mounted||!sd_same_card())return false;
    for(unsigned i=0;i<JPEG_PAGES;i++)if(!jpg.page[i])return false;
    bool opened=false;
    for(unsigned i=next_id;i<=99999;i++){
        snprintf(path,sizeof path,"%s/FPV%05u.AVI",sd_status.drive,i);
        FRESULT r=f_open(&avi,path,FA_CREATE_NEW|FA_WRITE);
        if(r==FR_EXIST){next_id=i+1;continue;}
        if(r!=FR_OK)return false;
        opened=true;
        next_id=i+1;
        break;
    }
    if(!opened)return false;
    uint8_t *p=jpg.page[0];
    avi_header(p,0,0,0,false);
    if(!put_bytes(p,512)||f_sync(&avi)!=FR_OK){(void)f_close(&avi);return false;}
    stats=(clip_status_t){.number=next_id-1,.started=now,.open=true};
    diagnostic=test;
    failed=false;
    expected=0;
    hash=2166136261u;
    last_sync=now;
    return true;
}

static bool write_index(void)
{
    uint8_t *p=jpg.page[0];
    memcpy(p,"idx1",4);le32(p+4,stats.frames*16);
    unsigned off=0,n=8;
    for(unsigned i=0;i<stats.frames;i++){
        if(n+16>512){
            if(!put_bytes(p,n))return false;
            n=0;
        }
        unsigned bytes=*index_at(&jpg,i)*512;
        avi_index(p+n,bytes,off);
        off+=bytes;
        n+=16;
    }
    return off==stats.bytes&&put_bytes(p,n);
}

static bool verify_closed(void)
{
    if(f_open(&avi,path,FA_READ)!=FR_OK)return false;
    UINT n=0;
    uint8_t *p=jpg.page[0];
    unsigned total=512+stats.bytes+8+16*stats.frames;
    bool ok=f_size(&avi)==total&&f_read(&avi,p,512,&n)==FR_OK&&n==512&&
        !memcmp(p,"RIFF",4)&&get32(p+4)+8==total&&!memcmp(p+188,"MJPG",4)&&
        get32(p+48)==stats.frames&&get32(p+504)==4+stats.bytes;
    if(ok&&diagnostic){
        // Only the explicit post-demodulation test rereads all payloads.
        uint32_t read_hash=2166136261u;
        for(unsigned i=0;ok&&i<stats.bytes;i+=512){
            ok=f_read(&avi,p,512,&n)==FR_OK&&n==512;
            if(ok)read_hash=checksum(read_hash,p);
        }
        ok=ok&&read_hash==hash;
    }
    if(ok)ok=f_lseek(&avi,512+stats.bytes)==FR_OK&&f_read(&avi,p,8,&n)==FR_OK&&
        n==8&&!memcmp(p,"idx1",4)&&get32(p+4)==16*stats.frames;
    return f_close(&avi)==FR_OK&&ok;
}

bool clip_finish(uint32_t now)
{
    if(!stats.open)return stats.frames==CLIP_FRAMES&&!failed;
    stats.elapsed=now-stats.started;
    bool ok=!failed&&stats.frames&&write_index()&&sync_header(stats.elapsed,true);
    if(f_close(&avi)!=FR_OK)ok=false;
    if(ok)ok=verify_closed();
    failed=!ok;
    stats.open=false;
    sd_write_counters();
    printf("\nLCD_AVI file=%05u frames=%u ms=%u bytes=%u test=%d verify=%u skipped=%u limited=%u\n",
        (unsigned)stats.number,(unsigned)stats.frames,(unsigned)stats.elapsed,(unsigned)stats.bytes,
        diagnostic,ok,(unsigned)stats.skipped,(unsigned)stats.clipped);
    return ok;
}

bool clip_feed(uint32_t frame,unsigned y,const uint8_t *gray,const uint8_t *tint,
               unsigned color,uint32_t now)
{
    // Mirror mode encodes directly from the same strips. Only a recording
    // owns a file. A preview must never open an AVI, even after a rollover.
    bool recording=!preview_only;
    if(failed&&recording)return false;
    if(preview_only&&stats.open)return false;
    // Between segments, defer creating a new file until the first row.
    if(recording&&!stats.open){
        if(stats.frames!=CLIP_FRAMES)return false;
        if(y!=0)return true;
        if(!clip_start(now,diagnostic))return false;
    }
    if(y>=AVI_H)return true;
    if(y==0){
        if(recording&&expected)stats.skipped++;
        sequence=frame;expected=0;
        jpeg_begin(&jpg);
    }
    if(sequence!=frame||y!=expected)return true;
    jpeg_strip(&jpg,gray,tint,color);
    expected+=8;
    if(expected<AVI_H)return true;
    expected=0;
    unsigned len=jpeg_end(&jpg);
    if(!len){if(recording)stats.skipped++;return true;}
    if(preview)preview(&jpg,len);
    if(!recording)return true;
    for(unsigned i=0;i<len/512;i++){
        const uint8_t *p=jpg.page[i];
        if(!put_bytes(p,512)){failed=true;return false;}
        if(diagnostic)hash=checksum(hash,p);
    }
    *index_at(&jpg,stats.frames)=len/512;
    stats.bytes+=len;
    stats.frames++;
    stats.clipped+=jpg.clipped;
    stats.elapsed=now-stats.started;
    if(stats.frames==CLIP_FRAMES)return clip_finish(now);
    // A sudden unplug can still damage FAT. Periodic checkpoints leave
    // a playable header for completed frames where the volume survives.
    if(now-last_sync>=5000){
        last_sync=now;
        if(!sync_header(stats.elapsed,false)){failed=true;return false;}
    }
    return true;
}

// SPDX-License-Identifier: GPL-3.0-only
#include "card/memory.h"

static unsigned previews;
static void preview(const jpeg_t *jpg,unsigned len)
{
    assert(len>=512&&len<=AVI_MAX_FRAME&&len%512==0);
    assert(!memcmp(jpg->page[0],"00dc",4)&&get32(jpg->page[0]+4)==len-8);
    assert(jpg->page[0][8]==255&&jpg->page[0][9]==216);
    assert(jpg->page[len/512-1][510]==255&&jpg->page[len/512-1][511]==217);
    previews++;
}
static bool frame(unsigned id)
{
    uint8_t gray[240*8];memset(gray,40+id%180,sizeof gray);
    for(unsigned y=0;y<AVI_H;y+=8)
        if(!clip_feed(id,y,gray,NULL,0,id*66))return false;
    return true;
}

int main(void)
{
    uint8_t lost[]={4,5,0,0,10,11,0,0};
    assert(fill_rows(lost,2,4,5,NULL)==2);
    assert(!memcmp(lost,(uint8_t[]){4,5,7,8,10,11,10,11},8));
    assert(!fill_rows(lost,2,4,0,NULL));

    lcd_prefs_t a={16,1,0,0,1,1},b={47,0,1,1,0,0},read={0};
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
    // Mirroring without a card, including a restarted preview mid-frame.
    unsigned initial=count;
    same=sd_status.mounted=false;
    clip_preview(preview,false);
    uint8_t head[240*8]={0};
    assert(clip_feed(1,0,head,NULL,0,1));
    clip_preview(preview,false);
    assert(clip_feed(1,8,head,NULL,0,2)&&!previews);
    assert(frame(2)&&frame(3)&&previews==2);
    assert(count==initial&&!opens&&!clip_status().open);
    same=sd_status.mounted=true;
    clip_preview(preview,true);
    FIL occupied;UINT written;
    assert(f_open(&occupied,"0:/FPV00001.AVI",FA_WRITE|FA_CREATE_NEW)==FR_OK);
    assert(f_write(&occupied,"untouched",9,&written)==FR_OK&&f_close(&occupied)==FR_OK);
    assert(clip_start(0,true)&&clip_status().number==2);
    for(unsigned i=1;i<=83;i++)assert(frame(i));
    assert(clip_finish(83*66));
    check_index(files+3,83);
    assert(previews==85);
    clip_preview(NULL,false);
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
    clip_preview(preview,false);
    assert(frame(1)&&previews==86&&!opens&&count==n+1);
    clip_preview(NULL,false);
    for(unsigned i=0;i<count;i++)free(files[i].data);
    puts("ok   card, profiles, bad sectors, file protection, MJPEG index and rollover");
}

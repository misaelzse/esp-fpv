// SPDX-License-Identifier: GPL-3.0-only
// This FatFs stub has no writer. All accepted opens must be read-only.
#include "card_check.h"
#include "lcd_clip.h"
#include "lcd_media.h"
#include "ff.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static FILINFO entries[300];
static unsigned count,dirs,opened,received,items,indexes[8],reads;
static bool same=true,short_read,blocked,bad_dir,seek_error;
static uint8_t bytes[520+66*(512+16)];
static file_t sample={.data=bytes,.size=sizeof bytes};
sd_status_t sd_status={.mounted=true,.drive="0:"};
bool sd_same_card(void){return same;}

FRESULT f_stat(const char *name,FILINFO *out)
{
    assert(!strncmp(name,"0:/FPV",6)&&strlen(name)==15);
    for(unsigned i=0;i<count;i++)if(!strcmp(entries[i].fname,name+3)){
        *out=entries[i];return FR_OK;
    }
    return FR_MISSING;
}
FRESULT f_open(FIL *f,const char *name,unsigned mode)
{
    FILINFO st;
    assert(mode==FA_READ&&!opened&&f_stat(name,&st)==FR_OK);
    opened++;*f=(FIL){&sample,0,mode};return FR_OK;
}
FRESULT f_close(FIL *f){assert(opened==1&&f->slot);opened--;f->slot=NULL;return FR_OK;}
FRESULT f_lseek(FIL *f,unsigned at)
{
    if(seek_error||at>sample.size)return FR_IO;
    f->cursor=at;return FR_OK;
}
FRESULT f_read(FIL *f,void *dst,unsigned n,UINT *actual)
{
    assert(f->slot==&sample&&f->mode==FA_READ);
    if(f->cursor+n>sample.size)return FR_IO;
    reads++;
    if(short_read)n--;
    memcpy(dst,bytes+f->cursor,n);
    f->cursor+=n;*actual=n;return FR_OK;
}
FRESULT f_opendir(FF_DIR *dir,const char *root)
{
    assert(!dirs&&!strcmp(root,"0:/"));dirs++;dir->cursor=0;return FR_OK;
}
FRESULT f_readdir(FF_DIR *dir,FILINFO *data)
{
    if(bad_dir)return FR_IO;
    *data=dir->cursor<count?entries[dir->cursor++]:(FILINFO){0};
    return FR_OK;
}
FRESULT f_closedir(FF_DIR *dir){(void)dir;assert(dirs==1);dirs--;return FR_OK;}
static bool send_line(const char *line,unsigned size)
{
    assert(size<=MEDIA_LINE&&size>49&&!memcmp(line,"\nLCD_DATA F 00000001 ",21));
    assert(line[size-1]=='\n');received++;return !blocked;
}
static bool show(media_item_t item)
{
    assert(items<8&&item.size==sizeof bytes&&item.frames==66&&item.ms==3300);
    indexes[items++]=item.id;
    return !blocked;
}
static void add(unsigned id,unsigned attr,unsigned size)
{
    FILINFO *f=entries+count++;
    snprintf(f->fname,sizeof f->fname,"FPV%05u.AVI",id);
    f->fattrib=attr;f->fsize=size;
}

int main(void)
{
    unsigned id,at;
    assert(media_read_request("00001 0",&id,&at)&&id==1&&!at);
    assert(media_read_request("99999 32768",&id,&at)&&id==99999&&at==32768);
    assert(!media_number(NULL,99999,&id)&&!media_read_request(NULL,&id,&at));
    const char *bad[]={"","../01 0","-0001 0","00000 0","0001 0","00001 1","00001 -1",
        "00001 000000000","99999 30015488","00001 0 ","00001 32768x","00001 0\n","00001  0"};
    for(unsigned i=0;i<sizeof bad/sizeof *bad;i++)assert(!media_read_request(bad[i],&id,&at));
    assert(!media_expired(3998,UINT32_MAX-3000)&&media_expired(3999,UINT32_MAX-3000));
    assert(media_expired(7000,0)&&!media_expired(6999,0));
    char line[MEDIA_LINE];
    assert(!media_line(line,'X',1,0,512,bytes,512));
    assert(!media_line(line,'V',1,512,512,bytes,512));
    assert(!media_line(line,'F',1,0,600,bytes,511));
    assert(!media_line(line,'F',1,0,600,bytes,513));
    assert(media_line(line,'F',1,512,513,bytes,1)==53);
    assert(media_line(line,'V',1,0,512,bytes,512)==733);
    assert(line[730]=='A'&&line[731]=='='&&line[732]=='\n');

    avi_header(bytes,66,512*66,3300,true);
    unsigned end=512+512*66;
    memcpy(bytes+end,"idx1",4);le32(bytes+end+4,66*16);
    for(unsigned i=0;i<66;i++)avi_index(bytes+end+8+i*16,512,512*i);
    add(0,0,sizeof bytes);
    add(20,AM_HID,sizeof bytes);add(21,AM_DIR,sizeof bytes);add(22,AM_SYS,sizeof bytes);
    add(23,0,512);add(24,0,30000001);add(25,0,sizeof bytes-1);
    strcpy(entries[count++].fname,"NOTES.TXT");
    for(unsigned i=1;i<=11;i++)add(i,0,sizeof bytes);
    media_page_t page;
    assert(media_list(0,show,&page)&&page.cursor==16&&page.count==8&&page.ignored==3);
    assert(!opened&&!dirs&&items==8&&indexes[0]==1&&indexes[7]==8);items=0;
    assert(media_list(page.cursor,show,&page)&&page.count==3&&!page.cursor);
    assert(indexes[0]==9&&indexes[2]==11&&!dirs&&!opened);items=0;
    blocked=true;assert(!media_list(0,show,&page)&&!dirs&&!opened);blocked=false;
    bad_dir=true;assert(!media_list(0,show,&page)&&!dirs);bad_dir=false;
    assert(!media_list(65536,show,&page)&&!media_list(0,NULL,&page));
    assert(!strcmp(media_read(20,0,send_line),"FILE"));
    assert(!strcmp(media_read(25,0,send_line),"FILE")&&!opened);
    assert(!strcmp(media_read(1,1,send_line),"INVALID"));
    assert(!strcmp(media_read(1,65536,send_line),"INVALID")&&!opened);
    assert(!strcmp(media_read(1,0,send_line),"OK")&&received==64&&opened);
    unsigned start=reads;
    assert(!strcmp(media_read(1,0,send_line),"OK")&&received==128&&reads==start+64);
    assert(!strcmp(media_read(1,32768,send_line),"OK")&&received==134&&!opened);
    blocked=true;assert(!strcmp(media_read(1,0,send_line),"LINK")&&!opened);blocked=false;
    assert(!strcmp(media_read(1,0,send_line),"OK")&&opened);
    same=false;
    assert(!strcmp(media_read(1,32768,send_line),"CARD")&&!opened&&!media_list(0,show,&page));
    same=true;short_read=true;
    assert(!strcmp(media_read(1,0,send_line),"FILE")&&!opened);
    short_read=false;assert(!strcmp(media_read(1,0,send_line),"OK"));
    short_read=true;assert(!strcmp(media_read(1,32768,send_line),"CARD")&&!opened);
    short_read=false;seek_error=true;
    assert(!strcmp(media_read(1,0,send_line),"FILE")&&!opened);seek_error=false;
    unsigned faults[]={0,4,12,44,48,64,68,108,140,188,504,508,end,end+4};
    for(unsigned i=0;i<sizeof faults/sizeof *faults;i++){
        unsigned k=faults[i];bytes[k]^=1;
        assert(!strcmp(media_read(1,0,send_line),"FILE")&&!opened);
        bytes[k]^=1;
    }
    sd_status.mounted=false;
    assert(!media_list(0,show,&page)&&!strcmp(media_read(1,0,send_line),"CARD"));
    sd_status.mounted=true;
    items=count=0;
    for(unsigned i=1;i<=24;i++)add(i,0,512);
    assert(media_list(0,show,&page)&&!items&&page.cursor==16&&page.ignored==16);
    assert(media_list(page.cursor,show,&page)&&!items&&!page.cursor&&page.ignored==8);
    for(count=0;count<280;count++)strcpy(entries[count].fname,"OTHER.TXT");
    add(1,0,sizeof bytes);
    assert(media_list(0,show,&page)&&!items&&page.cursor==256);
    assert(media_list(256,show,&page)&&items==1&&!page.cursor&&!dirs&&!opened);
    media_close();media_close();
    puts("ok   USB file pages, card removal, malformed AVI, range retries, lease and link loss");
}

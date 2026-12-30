// SPDX-License-Identifier: GPL-3.0-only
#include "panel_protocol.h"
#include "panel_ui.h"
#include "lcd_scan.h"
#include "volume_probe.h"
#include <assert.h>
#include <stdio.h>

static parser_event_t parse(panel_parser_t *p,const char *s)
{
    parser_event_t out=LEGACY;
    while(*s)out=panel_byte(p,(unsigned char)*s++);
    return out;
}

int main(void)
{
    sweep_t scan={0};
    assert(!sweep_cancel(&scan,16)&&!sweep_cancelled(&scan));
    sweep_begin(&scan);
    assert(!sweep_cancel(&scan,48)&&sweep_end(&scan)==-1);
    for(unsigned n=0;n<48;n++){
        sweep_begin(&scan);
        uint8_t seen[6],hits[6];sweep_snapshot(&scan,seen,hits);
        assert(!seen[n/8]&&!hits[n/8]);
        sweep_note(&scan,n,n%2==0);
        sweep_snapshot(&scan,seen,hits);
        assert(seen[n/8]==(1u<<(n%8)));
        assert(hits[n/8]==(n%2==0?(1u<<(n%8)):0u));
        assert(sweep_cancel(&scan,n)&&sweep_cancelled(&scan));
        assert(!sweep_cancel(&scan,(n+1)%48));
        assert(sweep_end(&scan)==(int)n&&!sweep_cancelled(&scan));
    }
    lcd_prefs_t cfg={0};
    for(unsigned i=0;i<48;i++){
        char bytes[]="B1 0 1 0";
        bytes[0]="RABEFL"[i/8];bytes[1]='1'+i%8;
        assert(parse_prefs(bytes,&cfg)&&cfg.channel==i&&cfg.wide==0&&cfg.gray==1&&cfg.automatic==0);
    }
    assert(!parse_prefs("A1 1 2 0",&cfg)&&!parse_prefs("B0 0 0 0",&cfg));
    assert(!parse_prefs("E9 1 0 1",&cfg)&&!parse_prefs("B1 0 1 0 ",&cfg));
    assert(!parse_prefs("D3 1 1 1",&cfg)&&!parse_prefs("B5 - 1 1",&cfg));
    assert(parse_prefs("B1 0 0 1",&cfg)&&cfg.channel==16);
    assert(!parse_prefs("B1 0 0 1 2",&cfg));
    assert(parse_prefs("B1 0 0 1 0",&cfg)&&!cfg.meter);
    assert(parse_prefs("B1 0 0 1",&cfg)&&cfg.meter);
    assert(!cfg.english);
    cfg.english=1;
    assert(parse_prefs("B1 0 0 1 1",&cfg)&&cfg.english);
    cfg.english=0;
    panel_parser_t p={0};
    assert(parse(&p,"P")==LEGACY&&parse(&p,":SA")==COLLECT&&parse(&p,"VE B1 0 0 1\n")==COMMAND);
    assert(!strcmp(p.line.body,"SAVE B1 0 0 1"));
    assert(parse(&p,":01234567890123456789012345678901234567891\n")==COLLECT);
    assert(parse(&p,":GET\x01\n")==COLLECT&&parse(&p,":GET\n")==COMMAND);
    assert(!erase_valid("00000000",0,0)&&!erase_valid("ABCDEF00",0xabcdef00u,20001));
    assert(!erase_valid("ABCDEF01",0xabcdef00u,10)&&erase_valid("ABCDEF00",0xabcdef00u,999));
    assert(!erase_valid("XYZ",1,0)&&!erase_valid("0000000G",1,0));

    panel_menu_t menu={0};
    #define STEP(key,live,rec,up,time) panel_action(&menu,&cfg,key,live,rec,up,time)
    assert(STEP(PRESS_SINGLE,0,0,1,10)==DEVICE_SCAN);
    assert(STEP(PRESS_SINGLE,1,0,1,11)==DEVICE_RECORD);
    assert(STEP(PRESS_SINGLE,0,1,1,12)==DEVICE_RECORD);
    assert(STEP(PRESS_LONG,1,1,0,13)==DEVICE_NONE&&!cfg.wide);
    assert(STEP(PRESS_DOUBLE,1,1,1,14)==DEVICE_NONE&&!menu.page);
    assert(STEP(PRESS_LONG,1,0,0,15)==DEVICE_NONE&&cfg.wide);
    assert(STEP(PRESS_DOUBLE,1,0,1,16)==DEVICE_NONE&&menu.page==SCREEN_MENU);
    assert(STEP(PRESS_LONG,0,0,0,17)==DEVICE_NONE&&menu.page==SCREEN_MANUAL&&!cfg.automatic);
    assert(STEP(PRESS_SINGLE,0,0,1,18)==DEVICE_TUNE&&cfg.channel==17);
    assert(STEP(PRESS_DOUBLE,1,0,1,19)==DEVICE_TUNE&&cfg.channel==25);
    assert(STEP(PRESS_LONG,1,0,0,20)==DEVICE_NONE&&!menu.page);
    assert(STEP(PRESS_LONG,0,0,0,20)==DEVICE_NONE&&menu.page==SCREEN_MANUAL);
    for(unsigned n=0;n<48;n++){
        cfg.channel=n;
        assert(STEP(PRESS_SINGLE,1,0,1,21)==DEVICE_TUNE&&cfg.channel==(n+1)%48);
        cfg.channel=n;
        assert(STEP(PRESS_DOUBLE,0,0,1,21)==DEVICE_TUNE&&cfg.channel==(n+8)%48);
        assert(menu.page==SCREEN_MANUAL&&!cfg.automatic);
    }
    cfg.channel=47;
    assert(STEP(PRESS_SINGLE,1,0,1,21)==DEVICE_TUNE&&cfg.channel==0);
    assert(STEP(PRESS_LONG,0,0,0,21)==DEVICE_NONE&&!menu.page);
    // The language changes in place, back and forth, and leaves the other settings alone.
    STEP(PRESS_DOUBLE,0,0,1,22);
    for(unsigned i=0;i<ITEM_LANGUAGE;i++)STEP(PRESS_SINGLE,0,0,1,22);
    lcd_prefs_t before=cfg;
    assert(STEP(PRESS_LONG,0,0,0,22)==DEVICE_NONE&&menu.page==SCREEN_MENU&&cfg.english==!before.english);
    assert(STEP(PRESS_LONG,0,0,0,22)==DEVICE_NONE&&!memcmp(&cfg,&before,sizeof cfg));
    STEP(PRESS_DOUBLE,0,0,1,22);
    STEP(PRESS_DOUBLE,0,0,1,22);
    for(unsigned i=0;i<ITEM_FORMAT;i++)STEP(PRESS_SINGLE,0,0,1,23+i);
    assert(STEP(PRESS_LONG,0,0,0,1000)==DEVICE_NONE&&menu.page==SCREEN_ERASE);
    assert(STEP(PRESS_CONFIRM,0,0,0,4100)==DEVICE_NONE);
    STEP(PRESS_NONE,0,0,1,4300);
    assert(STEP(PRESS_CONFIRM,0,0,0,7600)==DEVICE_ERASE);
    panel_go(&menu,SCREEN_ERASE,9000);
    STEP(PRESS_NONE,0,0,1,9100);
    assert(STEP(PRESS_CONFIRM,0,0,0,20000)==DEVICE_NONE&&!menu.page);

    // A tap begun while searching cannot become REC when signal arrives.
    assert(tap_stale(PRESS_SINGLE,SCREEN_LIVE,0,0,SCREEN_LIVE,1,0));
    assert(tap_stale(PRESS_SINGLE,SCREEN_LIVE,1,0,SCREEN_LIVE,0,0));
    assert(tap_stale(PRESS_SINGLE,SCREEN_LIVE,1,1,SCREEN_LIVE,1,0));
    assert(tap_stale(PRESS_SINGLE,SCREEN_FILES,0,0,SCREEN_LIVE,1,0));
    assert(!tap_stale(PRESS_SINGLE,SCREEN_LIVE,1,1,SCREEN_LIVE,0,1));
    assert(!tap_stale(PRESS_DOUBLE,SCREEN_LIVE,0,0,SCREEN_LIVE,1,0));
    panel_go(&menu,SCREEN_FILES,20010);
    for(int p=PRESS_NONE;p<=PRESS_CONFIRM;p++){
        assert(STEP(p,1,0,1,60000)==DEVICE_NONE&&menu.page==SCREEN_FILES);
    }
    panel_go(&menu,SCREEN_ERASE,UINT32_MAX-1499);
    STEP(PRESS_NONE,0,0,1,500);
    assert(STEP(PRESS_CONFIRM,0,0,0,8501)==DEVICE_NONE&&menu.page==SCREEN_LIVE);
    gesture_t g={0};
    assert(gesture_read(&g,false,1000,0)==PRESS_NONE);
    gesture_read(&g,true,1100,0);gesture_read(&g,true,1130,0);
    gesture_read(&g,false,1200,0);gesture_read(&g,false,1230,0);
    assert(gesture_read(&g,false,1580,0)==PRESS_SINGLE);
    gesture_read(&g,true,1600,0);gesture_read(&g,true,1640,0);
    gesture_read(&g,false,1680,0);gesture_read(&g,false,1720,0);
    gesture_read(&g,true,1800,0);gesture_read(&g,true,1840,0);
    gesture_read(&g,false,1900,0);
    assert(gesture_read(&g,false,1940,0)==PRESS_DOUBLE);
    gesture_read(&g,true,2000,1);gesture_read(&g,true,2040,1);
    assert(gesture_read(&g,true,2800,1)==PRESS_NONE);
    assert(gesture_read(&g,true,5039,1)==PRESS_NONE);
    assert(gesture_read(&g,true,5040,1)==PRESS_CONFIRM);
    assert(gesture_read(&g,true,7000,1)==PRESS_NONE);
    uint8_t sector[512]={0};
    assert(sector_kind(sector)==V_ZERO);
    sector[510]=0x55;sector[511]=0xaa;
    sector[450]=12;sector[455]=8;sector[459]=5;
    assert(first_sector(sector,2000).partitions==0);
    assert(first_sector(sector,8000).partitions==1);
    puts("ok   48 channels, button/menu actions, format confirmation, serial framing and card probe");
}

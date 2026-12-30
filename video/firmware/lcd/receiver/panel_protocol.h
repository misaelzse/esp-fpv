// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <string.h>
#include "lcd_settings.h"

typedef struct {char body[36];} panel_line_t;
typedef struct {panel_line_t line;unsigned n;bool active,bad;} panel_parser_t;
typedef enum { LEGACY, COLLECT, COMMAND } parser_event_t;
static inline parser_event_t panel_byte(panel_parser_t *p,uint8_t c)
{
    if(c==':'){p->active=true;p->n=0;p->bad=false;return COLLECT;}
    if(!p->active)return LEGACY;
    if(c=='\n'||c=='\r'){
        p->active=false;
        p->line.body[p->n]=0;
        return p->bad||!p->n?COLLECT:COMMAND;
    }
    if(c<32||c>126||p->n+1>=sizeof(p->line.body))p->bad=true;
    else p->line.body[p->n++]=c;
    return COLLECT;
}

// The command does not carry the language: the one already in *v stays.
static inline bool parse_prefs(const char *s,lcd_prefs_t *v)
{
    size_t n=strlen(s);
    if((n!=8&&(n!=10||s[8]!=' '))||s[2]!=' '||s[4]!=' '||s[6]!=' ')return false;
    const char *bands="RABEFL",*band=strchr(bands,s[0]);
    if(!band||s[1]<'1'||s[1]>'8')return false;
    *v=(lcd_prefs_t){(uint8_t)((band-bands)*8+s[1]-'1'),s[3]-'0',s[5]-'0',s[7]-'0',n==10?s[9]-'0':1,v->english};
    return prefs_valid(*v);
}
static inline bool erase_valid(const char *s,uint32_t code,uint32_t age)
{
    if(!code||age>20000||strlen(s)!=8)return false;
    uint32_t value=0;
    for(int i=0;i<8;i++){
        const char *digits="0123456789ABCDEF",*d=strchr(digits,s[i]);
        if(!d)return false;
        value=(value<<4)|(unsigned)(d-digits);
    }
    return value==code;
}

// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stddef.h>
#include <stdint.h>
#include <stdbool.h>

enum { MEDIA_CONTROL=0,MEDIA_VIDEO=1,MEDIA_FILES=2,MEDIA_TIMEOUT=7000,
       MEDIA_SLICE=512,MEDIA_LINE=756,MEDIA_PAGE=8,MEDIA_REQUEST=32768 };
typedef struct {unsigned id,size,frames,ms;} media_item_t;
typedef bool (*media_send_t)(const char *line,unsigned length);
typedef bool (*media_item_fn)(media_item_t item);
typedef struct {unsigned cursor,count,ignored;} media_page_t;

// All commands use a numeric id and a fixed root. No path input or file mutations.
bool media_number(const char *text,unsigned max,unsigned *out);
bool media_read_request(const char *text,unsigned *id,unsigned *at);
unsigned media_line(char *dst,char kind,unsigned id,unsigned offset,unsigned total,
                    const uint8_t *data,unsigned n);
bool media_list(unsigned first,media_item_fn emit,media_page_t *result);
const char *media_read(unsigned id,unsigned offset,media_send_t emit);
void media_close(void);
static inline bool media_expired(uint32_t now,uint32_t last)
{
    return (uint32_t)(now-last)>=MEDIA_TIMEOUT;
}

// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <string.h>

// RIFF AVI with one video stream. The first chunk and every following chunk start
// on SD sector boundaries. Entries are relative to the 'movi' FOURCC.
enum { AVI_W=224, AVI_H=168, AVI_SECTOR=512, AVI_MAX_FRAME=21*512 };
static inline void le32(uint8_t *p,uint32_t n)
{
    p[0]=n;p[1]=n>>8;p[2]=n>>16;p[3]=n>>24;
}
static inline uint32_t get32(const uint8_t *p)
{
    return p[0]|((uint32_t)p[1]<<8)|((uint32_t)p[2]<<16)|((uint32_t)p[3]<<24);
}

static inline void avi_index(uint8_t *dst,unsigned size,unsigned offset)
{
    memcpy(dst,"00dc",4);le32(dst+4,0x10);le32(dst+8,offset+4);le32(dst+12,size-8);
}

static inline void avi_header(uint8_t *p,unsigned frames,unsigned bytes,unsigned ms,bool index)
{
    const unsigned extra=index?8+frames*16:0;
    unsigned period=frames&&ms?((uint64_t)ms*1000+frames/2)/frames:66667;
    if(period<1000)period=1000;
    memset(p,0,AVI_SECTOR);
    memcpy(p,"RIFF",4);le32(p+4,AVI_SECTOR-8+bytes+extra);memcpy(p+8,"AVI LIST",8);
    le32(p+16,192);memcpy(p+20,"hdrlavih",8);le32(p+28,56);
    le32(p+32,period);le32(p+36,(uint64_t)AVI_MAX_FRAME*1000000/period);
    le32(p+44,index?16:0);le32(p+48,frames);le32(p+56,1);
    le32(p+60,AVI_MAX_FRAME);le32(p+64,AVI_W);le32(p+68,AVI_H);
    memcpy(p+88,"LIST",4);le32(p+92,116);memcpy(p+96,"strlstrh",8);le32(p+104,56);
    memcpy(p+108,"vidsMJPG",8);le32(p+128,period);le32(p+132,1000000);le32(p+140,frames);
    le32(p+144,AVI_MAX_FRAME);le32(p+148,UINT32_MAX);le32(p+160,AVI_W|(AVI_H<<16));
    memcpy(p+164,"strf",4);le32(p+168,40);le32(p+172,40);le32(p+176,AVI_W);le32(p+180,AVI_H);
    le32(p+184,1|(24<<16));memcpy(p+188,"MJPG",4);le32(p+192,AVI_W*AVI_H*3);
    memcpy(p+212,"JUNK",4);le32(p+216,280);
    memcpy(p+500,"LIST",4);le32(p+504,4+bytes);memcpy(p+508,"movi",4);
}

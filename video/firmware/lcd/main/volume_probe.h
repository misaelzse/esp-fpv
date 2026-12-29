// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <string.h>

typedef enum {
    V_UNKNOWN, V_ZERO, V_ERASED, V_MBR, V_FAT, V_EXFAT, V_NTFS, V_GPT, V_APFS, V_HFS, V_OTHER
} volume_kind_t;

typedef struct {
    volume_kind_t first,partition;
    uint32_t start,span;
    unsigned partitions,type,checked,empty;
} media_info_t;

static inline uint32_t disk_u32(const uint8_t *p)
{
    return p[0]|((uint32_t)p[1]<<8)|((uint32_t)p[2]<<16)|((uint32_t)p[3]<<24);
}
static inline bool all_equal(const uint8_t *p,uint8_t v)
{
    for(unsigned i=0;i<512;i++)if(p[i]!=v)return false;
    return true;
}
static inline volume_kind_t sector_kind(const uint8_t *p)
{
    if(all_equal(p,0))return V_ZERO;
    if(all_equal(p,255))return V_ERASED;
    if(!memcmp(p,"EFI PART",8))return V_GPT;
    if(!memcmp(p+32,"NXSB",4))return V_APFS;
    if(!memcmp(p,"H+",2)||!memcmp(p,"HX",2))return V_HFS;
    if(!memcmp(p+3,"EXFAT   ",8))return V_EXFAT;
    if(!memcmp(p+3,"NTFS    ",8))return V_NTFS;
    if(!memcmp(p+54,"FAT",3)||!memcmp(p+82,"FAT32",5))return V_FAT;
    if(p[510]==0x55&&p[511]==0xaa)return V_MBR;
    return V_UNKNOWN;
}
static inline media_info_t first_sector(const uint8_t *p,uint32_t capacity)
{
    media_info_t m={.first=sector_kind(p)};
    if(m.first!=V_MBR)return m;
    for(unsigned i=0;i<4;i++){
        const uint8_t *e=p+446+i*16;
        uint32_t start=disk_u32(e+8),span=disk_u32(e+12);
        if(!e[4]||!start||!span||start>=capacity||span>capacity-start)continue;
        if(!m.partitions++){m.start=start;m.span=span;m.type=e[4];}
    }
    return m;
}
static inline const char *volume_name(volume_kind_t kind)
{
    static const char *const names[]={"unknown","zero","erased","mbr","fat","exfat","ntfs","gpt","apfs","hfs","other"};
    return (unsigned)kind<sizeof(names)/sizeof(*names)?names[kind]:"unknown";
}

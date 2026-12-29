// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <string.h>

// The LCD uses 40 color samples for every four rows. Filter the color
// lattice without moving the luma samples that carry the OSD strokes.
// Separate the nibbles into byte lanes. The [1 2 1] x [1 2 1] kernel sums
// to 16, so even the largest component (15 * 16 + 8) fits in one lane.
static inline unsigned tint_lanes(unsigned pair)
{
    return ((pair<<4)|pair)&0x0f0fu;
}

static inline unsigned tint_column(const uint8_t *above,const uint8_t *row,
                                    const uint8_t *below,unsigned x)
{
    return tint_lanes(above[x])+2*tint_lanes(row[x])+tint_lanes(below[x]);
}

static inline uint8_t tint_pack(unsigned sum)
{
    // Round to the closest code. At a tie favor neutral (8) in each lane.
    sum+=0x0808u-((sum>>7)&0x0101u);
    return ((sum>>4)&15u)|((sum>>8)&240u);
}

static inline void smooth_tint(uint8_t *dst,unsigned width,const uint8_t *above,
                               const uint8_t *row,const uint8_t *below)
{
    if(!width)return;
    if(!above)above=row;
    if(!below)below=row;
    unsigned mid=tint_column(above,row,below,0),left=mid;
    for(unsigned x=0;x+1<width;x++){
        unsigned right=tint_column(above,row,below,x+1);
        dst[x]=tint_pack(left+2*mid+right);
        left=mid;
        mid=right;
    }
    dst[width-1]=tint_pack(left+3*mid);
}

// The anchors must belong to this field. Compute a weight once per row,
// so the inner loop does not divide on a noisy reception.
static inline void mix_rows(uint8_t *dst,unsigned width,const uint8_t *a,
                            const uint8_t *b,unsigned k,unsigned span)
{
    if(!a||!b){if(a||b)memcpy(dst,a?a:b,width);return;}
    unsigned w=(256*k+span/2)/span;
    for(unsigned x=0;x<width;x++)dst[x]=((256-w)*a[x]+w*b[x]+128)>>8;
}

// Interpolate Cb and Cr independently. Averaging the packed byte leaks Cb into Cr.
static inline unsigned mix_tint(uint8_t *dst,unsigned width,const uint8_t *a,
                                const uint8_t *b,unsigned k,unsigned span)
{
    if(!a&&!b)return 0;
    if(!a||!b){memcpy(dst,a?a:b,width);return 1;}
    unsigned w=(256*k+span/2)/span;
    for(unsigned x=0;x<width;x++){
        unsigned cb=((256-w)*(a[x]>>4)+w*(b[x]>>4)+128)>>8;
        unsigned cr=((256-w)*(a[x]&15)+w*(b[x]&15)+128)>>8;
        dst[x]=(cb<<4)|cr;
    }
    return 1;
}

static inline unsigned fill_rows_between(uint8_t *data,unsigned width,unsigned height,
        unsigned valid,const uint8_t *previous,const uint8_t *following,unsigned ahead)
{
    if(!height||height>8||!(valid&((1u<<height)-1)))return 0;
    unsigned changed=0;
    for(unsigned i=0;i<height;){
        if(valid&(1u<<i)){i++;continue;}
        unsigned a=i;
        while(i<height&&!(valid&(1u<<i)))i++;
        unsigned n=i-a;
        const uint8_t *before=a?data+(a-1)*width:previous;
        const uint8_t *after=i<height?data+i*width:following;
        unsigned span=n+1+(i<height?0:ahead);
        for(unsigned k=1;k<=n;k++)mix_rows(data+(a+k-1)*width,width,before,after,k,span);
        changed+=n;
    }
    return changed;
}

static inline unsigned fill_rows(uint8_t *data,unsigned width,unsigned height,
                               unsigned valid,const uint8_t *previous)
{
    return fill_rows_between(data,width,height,valid,previous,NULL,0);
}

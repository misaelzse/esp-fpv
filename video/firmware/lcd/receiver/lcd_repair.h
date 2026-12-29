// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <string.h>

// The decoder reports which samples actually came from this field. A
// missing row is interpolated only between two neighbours of this field.
static inline unsigned fill_rows(uint8_t *data,unsigned width,unsigned height,
                               unsigned valid,const uint8_t *previous)
{
    if(!height||height>8||!(valid&((1u<<height)-1)))return 0;
    unsigned changed=0;
    for(unsigned i=0;i<height;){
        if(valid&(1u<<i)){i++;continue;}
        unsigned a=i;
        while(i<height&&!(valid&(1u<<i)))i++;
        unsigned n=i-a;
        const uint8_t *before=a?data+(a-1)*width:previous;
        const uint8_t *after=i<height?data+i*width:NULL;
        for(unsigned k=1;k<=n;k++){
            uint8_t *dst=data+(a+k-1)*width;
            if(!before||!after)memcpy(dst,before?before:after,width);
            else if(n==1)for(unsigned x=0;x<width;x++)
                dst[x]=(before[x]+after[x]+1)>>1;
            else for(unsigned x=0;x<width;x++)
                dst[x]=((n+1-k)*before[x]+k*after[x]+(n+1)/2)/(n+1);
        }
        changed+=n;
    }
    return changed;
}

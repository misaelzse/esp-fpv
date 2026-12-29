// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>

// Only the RF owner retunes. A cancellation pins the channel that was
// painted at the time of the press, even if the tuner moved in the meantime.
enum { SWEEP_IDLE=0, SWEEP_BUSY=49, SWEEP_CHANNELS=48 };
typedef struct {atomic_uint choice,seen[6],hits[6];} sweep_t;
static inline void sweep_begin(sweep_t *s)
{
    for(unsigned i=0;i<6;i++){
        atomic_store(&s->seen[i],0);
        atomic_store(&s->hits[i],0);
    }
    atomic_store(&s->choice,SWEEP_BUSY);
}
static inline void sweep_note(sweep_t *s,unsigned n,bool hit)
{
    if(n>=SWEEP_CHANNELS||atomic_load(&s->choice)!=SWEEP_BUSY)return;
    unsigned mask=1u<<(n%8);
    atomic_fetch_or(&s->seen[n/8],mask);
    if(hit)atomic_fetch_or(&s->hits[n/8],mask);
}
static inline void sweep_snapshot(const sweep_t *s,uint8_t seen[6],uint8_t hits[6])
{
    for(unsigned i=0;i<6;i++){
        seen[i]=(uint8_t)atomic_load(&s->seen[i]);
        hits[i]=seen[i]&(uint8_t)atomic_load(&s->hits[i]);
    }
}
static inline bool sweep_cancel(sweep_t *s,unsigned n)
{
    unsigned expected=SWEEP_BUSY;
    return n<SWEEP_CHANNELS&&atomic_compare_exchange_strong(&s->choice,&expected,n+1);
}
static inline bool sweep_cancelled(const sweep_t *s)
{
    unsigned n=atomic_load(&s->choice);
    return n!=SWEEP_IDLE&&n!=SWEEP_BUSY;
}
static inline int sweep_end(sweep_t *s)
{
    unsigned n=atomic_exchange(&s->choice,SWEEP_IDLE);
    return n>0&&n<=SWEEP_CHANNELS?(int)n-1:-1;
}
extern sweep_t lcd_sweep;
void lcd_step(void);

/* ring_clock: how many bytes a DMA of constant speed has written, calculated from the CPU cycle counter.
 *
 * CPU (240 MHz) and sample clock (40 MHz, one byte a sample) come from the same PLL, so a byte takes exactly
 * RING_CLOCK_CYCLES. The system timer comes from the crystal of that PLL and keeps the same time, in steps of
 * RING_CLOCK_BYTES_US. It also runs when the cycle counter stands still, as it may in a sleeping CPU.
 *
 * Portable C: no ESP-IDF headers; the same file builds in the host test. */
#pragma once
#include <stdint.h>

#define RING_CLOCK_CYCLES 6u
#define RING_CLOCK_BYTES_US 40u
#define RING_CLOCK_ROLL (1u << 30)       /* cycles; the counter wraps at 2^32 */
#define RING_CLOCK_SLACK 80              /* bytes: the two roundings of the timer */

typedef struct {
    uint32_t cycle, bytes;               /* `bytes` were written at `cycle` */
    int64_t time_us;                     /* the same by the timer */
    uint32_t time_bytes;
} ring_clock_t;

static inline void ring_clock_set(ring_clock_t *c, uint32_t bytes, uint32_t cycle, int64_t now_us)
{
    *c = (ring_clock_t){ .cycle = cycle, .bytes = bytes, .time_us = now_us, .time_bytes = bytes };
}

static inline uint32_t ring_clock_bytes(ring_clock_t *c, uint32_t cycle)
{
    const uint32_t gone = (cycle - c->cycle) / RING_CLOCK_CYCLES;
    if (gone < RING_CLOCK_ROLL / RING_CLOCK_CYCLES) return c->bytes + gone;
    c->bytes += gone;
    c->cycle += gone * RING_CLOCK_CYCLES;
    return c->bytes;
}

static inline uint32_t ring_clock_bytes_by_time(const ring_clock_t *c, int64_t now_us)
{
    return c->time_bytes + (uint32_t)(now_us - c->time_us) * RING_CLOCK_BYTES_US;
}

/* After a sleep, with both clocks read at the same moment: makes up for the cycles that were not counted. */
static inline void ring_clock_woken(ring_clock_t *c, uint32_t cycle, int64_t now_us)
{
    const uint32_t by_time = ring_clock_bytes_by_time(c, now_us);
    const int32_t missing = (int32_t)(by_time - ring_clock_bytes(c, cycle));
    if (missing >= -RING_CLOCK_SLACK && missing <= RING_CLOCK_SLACK) return;
    c->bytes = by_time;
    c->cycle = cycle;
}

/* The count nearest to `estimate` that lies at `offset` of a ring of ring_bytes (a power of two). */
static inline uint32_t ring_clock_nearest(uint32_t estimate, uint32_t offset, uint32_t ring_bytes)
{
    const uint32_t ahead = (offset - estimate) & (ring_bytes - 1u);
    return ahead > ring_bytes / 2u ? estimate + ahead - ring_bytes : estimate + ahead;
}

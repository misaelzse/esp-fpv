/* The exact write position: bytes that a DMA has written, from the cycle counter of the CPU. */
#include <stdbool.h>
#include "check.h"
#include "ring_clock.h"

#define RING 32768u
#define CYCLES_US 240u

static int64_t us_of(uint64_t cycles) { return (int64_t)(cycles / CYCLES_US); }

static void test_every_byte_takes_six_cycles(void)
{
    ring_clock_t c;
    ring_clock_set(&c, 1000, 0xFFFFFF00u, 5);
    CHECK(ring_clock_bytes(&c, 0xFFFFFF00u) == 1000);
    CHECK(ring_clock_bytes(&c, 0xFFFFFF05u) == 1000);
    CHECK(ring_clock_bytes(&c, 0xFFFFFF06u) == 1001);
    CHECK(ring_clock_bytes(&c, 0x100u) == 1000 + 512 / 6);         /* over the wrap of the counter */
}

/* Five minutes: the counter wraps 16 times, and no rounding may add up. */
static void test_no_error_adds_up(void)
{
    const uint64_t start = 0xF0000123u, end = start + 300000000ull * CYCLES_US;
    ring_clock_t c;
    ring_clock_set(&c, 77, (uint32_t)start, us_of(start));
    bool exact = true;
    for (uint64_t now = start; exact && now < end;) {
        now += 100003u * (1u + (uint32_t)(now % 97u));
        if (now % 3u == 0) ring_clock_woken(&c, (uint32_t)now, us_of(now));
        exact = ring_clock_bytes(&c, (uint32_t)now) == 77u + (uint32_t)((now - start) / RING_CLOCK_CYCLES);
    }
    CHECK(exact);
}

/* The counter stands still while the CPU sleeps, the timer goes on. */
static void test_position_after_a_sleep(void)
{
    ring_clock_t c;
    ring_clock_set(&c, 0, 0, 0);
    uint64_t now = 0;                                               /* real time in cycles */
    uint32_t counted = 0;
    bool near = true;
    for (unsigned k = 0; near && k < 200000; ++k) {
        const uint32_t work = 3000u + k % 7001u, sleep = 24000u + k * 37u % 48000u;
        now += work + sleep;
        counted += work;
        ring_clock_woken(&c, counted, us_of(now));
        const int32_t off = (int32_t)(ring_clock_bytes(&c, counted) - (uint32_t)(now / RING_CLOCK_CYCLES));
        near = off >= -RING_CLOCK_SLACK && off <= RING_CLOCK_SLACK;
    }
    CHECK(near);
}

static void test_nearest_turn_of_the_ring(void)
{
    CHECK(ring_clock_nearest(100000, 100000 % RING, RING) == 100000);
    CHECK(ring_clock_nearest(100000, (100000 + 9000) % RING, RING) == 109000);
    CHECK(ring_clock_nearest(100000, (100000 - 9000) % RING, RING) == 91000);
    CHECK(ring_clock_nearest(0xFFFFFFF0u, 0x20u, RING) == 0x20u);   /* over the wrap of the count */
    CHECK(ring_clock_nearest(0x10u, RING - 0x20u, RING) == 0xFFFFFFE0u);
}

int main(void)
{
    test_every_byte_takes_six_cycles();
    test_no_error_adds_up();
    test_position_after_a_sleep();
    test_nearest_turn_of_the_ring();
    return check_result("write position from the cycle counter");
}

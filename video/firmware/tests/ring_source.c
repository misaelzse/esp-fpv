/* The write position of the receive DMA: from the cycle counter behind an anchor, by descriptors without one, over
 * sleeps, a restart of the DMA and a slip of its clock. The chip is made up: a DMA whose last bytes reach the memory
 * late, a cycle counter that stands still in a sleep, and a timer that does not. */
#include <stdlib.h>
#include <string.h>
#include "check.h"
#include "made_dma.h"
#include "ring_source.h"

#define CYCLES_US 240u
#define LATE 160u                       /* most bytes on their way to memory */
#define EXACT_LAG 450u                  /* bytes kept back for late ones, and the look at the marker */
#define NAMES 1000u                     /* address of the first descriptor */

_Alignas(4) uint8_t s_raw_ring[RAW_RING_BYTES];
int s_rx_dma_ch, s_rx_node_count;
ring_node_t s_rx_nodes[MAX_RING_DESCRIPTORS];
volatile uint32_t s_rx_epoch;

static uint64_t s_now, s_slept;         /* cycles since the start, and those that the counter missed */
static uint64_t s_dma_start;            /* the cycle at which the DMA began with the first descriptor */
static uint32_t s_in_memory;            /* bytes since then */
static uint32_t s_look_cycles;          /* time that a look at the cycle counter takes */

/* Bytes that the DMA has taken from the receiver. */
static uint32_t taken(void) { return (uint32_t)((s_now - s_dma_start) / 6u); }

static void pass(uint64_t cycles)
{
    s_now += cycles;
    if (!s_rx_node_count) return;
    const uint32_t end = taken(), late = (uint32_t)rand() % (LATE + 1u);
    for (; s_in_memory + late < end; ++s_in_memory) s_raw_ring[s_in_memory % RAW_RING_BYTES] = 0x11;
}

uint32_t esp_cpu_get_cycle_count(void)
{
    pass(s_look_cycles);
    return (uint32_t)(s_now - s_slept);
}

int64_t esp_timer_get_time(void)
{
    pass(30);
    return (int64_t)(s_now / CYCLES_US);
}

/* The register names the descriptor behind the one that is being filled, and moves on when that one is whole in memory. */
const made_dma_t *made_dma(void)
{
    static made_dma_t registers;
    const uint32_t filling = s_in_memory % RAW_RING_BYTES / CONTROL_BYTES;
    registers.channel[0].in.in_dscr_bf0.val = NAMES + (filling + 1u) % (uint32_t)s_rx_node_count;
    return &registers;
}

int ring_node_index(uint32_t address) { return (int)(address - NAMES); }

static void start_dma(void)
{
    s_rx_node_count = 0;
    for (uint32_t at = 0; at < RAW_RING_BYTES; at += CONTROL_BYTES) {
        const uint32_t left = RAW_RING_BYTES - at;
        s_rx_nodes[s_rx_node_count++] = (ring_node_t){ s_raw_ring + at, left < CONTROL_BYTES ? left : CONTROL_BYTES };
    }
    s_dma_start = s_now;
    s_in_memory = 0;
    ++s_rx_epoch;
}

static void stop_dma(void)
{
    s_rx_node_count = 0;
    ++s_rx_epoch;
}

static bool sleep_us(vc_source_t *src, uint32_t us)
{
    s_slept += us * CYCLES_US;
    pass(us * CYCLES_US);
    return ring_source_rested(src);
}

/* Bytes in memory that the position does not count yet. A position ahead of the memory gives nearly a whole ring. */
static uint32_t lag(uint32_t position) { return (s_in_memory - position) % RAW_RING_BYTES; }

static void begin(vc_source_t *src)
{
    s_look_cycles = 30;
    srand(1);
    pass(10000000);
    start_dma();
    pass(100000);
    ring_source_init(src);
}

/* The limits that belong to an exact position, and to one that moves by descriptors. */
static bool has_limits(const vc_source_t *src, bool exact)
{
    return ring_source_exact() == exact && src->safe_bytes == RAW_RING_BYTES - (exact ? 512u : 3u * CONTROL_BYTES) &&
           src->step_bytes == (exact ? 0u : 4096u);
}

/* Reads the position for so many ms, with sleeps between. Returns the largest lag. */
static uint32_t read_for(vc_source_t *src, unsigned ms)
{
    uint32_t last = src->write_pos(src->ctx), largest = 0;
    const uint32_t first = last;
    const uint64_t start = s_now;
    bool forwards = true, awake = true;
    while (s_now - start < (uint64_t)ms * 1000u * CYCLES_US) {
        for (unsigned looks = (unsigned)rand() % 100u; looks; --looks) {
            pass((uint64_t)(rand() % 6000));
            const uint32_t position = src->write_pos(src->ctx);
            forwards = forwards && (int32_t)(position - last) >= 0;
            last = position;
            if (lag(position) > largest) largest = lag(position);
        }
        awake = sleep_us(src, 60u + (uint32_t)rand() % 1500u) && awake;
    }
    CHECK(forwards);
    CHECK(awake);
    const int64_t missing = (int64_t)((s_now - start) / 6u) - (int64_t)(src->write_pos(src->ctx) - first);
    CHECK(llabs(missing) <= 2 * (int64_t)CONTROL_BYTES);         /* no turn of the ring lost or counted twice */
    return largest;
}

static void test_one_anchor_lasts(void)
{
    const uint32_t before = ring_source_anchors();
    vc_source_t src = {0};
    begin(&src);
    CHECK(has_limits(&src, true));
    CHECK(read_for(&src, 3000) <= EXACT_LAG);
    CHECK(ring_source_anchors() == before + 1u);
}

/* Interrupts between all looks at the marker: its end is never seen in time. */
static void test_descriptors_give_the_position_without_an_anchor(void)
{
    vc_source_t src = {0};
    begin(&src);
    stop_dma();
    start_dma();
    s_look_cycles = 300;
    (void)sleep_us(&src, 200);
    CHECK(has_limits(&src, false));
    const uint32_t largest = read_for(&src, 300);
    CHECK(largest > EXACT_LAG && largest <= 2u * CONTROL_BYTES);
    CHECK(has_limits(&src, false));
    s_look_cycles = 30;
    (void)read_for(&src, 110);
    CHECK(has_limits(&src, true) && read_for(&src, 20) <= EXACT_LAG);
}

static void test_restart_of_the_dma(void)
{
    vc_source_t src = {0};
    begin(&src);
    (void)read_for(&src, 7);
    const uint32_t before = src.write_pos(src.ctx), anchors = ring_source_anchors();
    stop_dma();
    const uint32_t still = src.write_pos(src.ctx);
    CHECK(has_limits(&src, false) && still - before < 2u * EXACT_LAG);
    CHECK(sleep_us(&src, 1000) && src.write_pos(src.ctx) == still);
    CHECK(sleep_us(&src, 1000));
    CHECK(!sleep_us(&src, 4000));                                /* stands still for longer than a pause */
    CHECK(src.write_pos(src.ctx) == still);
    start_dma();
    const uint32_t again = src.write_pos(src.ctx);
    CHECK((int32_t)(again - still) >= 0 && has_limits(&src, false));
    (void)sleep_us(&src, 300);
    (void)sleep_us(&src, 100000);
    (void)sleep_us(&src, 300);
    CHECK(has_limits(&src, true) && ring_source_anchors() == anchors + 1u);
    CHECK(read_for(&src, 50) <= EXACT_LAG);
}

/* The counter would go on as if nothing had happened: only the register shows it. */
static void test_slip_that_nobody_reports(void)
{
    vc_source_t src = {0};
    begin(&src);
    (void)read_for(&src, 7);
    const uint32_t anchors = ring_source_anchors();
    s_dma_start += 6u * 9000u;
    s_in_memory -= 9000u;
    for (unsigned k = 0; k < 20; ++k) (void)sleep_us(&src, 600);
    CHECK(ring_source_anchors() > anchors && has_limits(&src, true));
    CHECK(read_for(&src, 50) <= EXACT_LAG);
}

int main(void)
{
    test_one_anchor_lasts();
    test_descriptors_give_the_position_without_an_anchor();
    test_restart_of_the_dma();
    test_slip_that_nobody_reports();
    return check_result("write position of the receive DMA");
}

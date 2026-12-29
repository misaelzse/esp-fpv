/* ring_source: write position of the receive DMA. See ring_source.h. */
#include "ring_source.h"
#include "esp_attr.h"
#include "esp_cpu.h"
#include "esp_timer.h"
#include "receiver.h"
#include "ring_clock.h"
#include "soc/ahb_dma_struct.h"

#define STALL_US 5000                    /* no progress of the DMA for so long: transport stopped */
#define CHECK_US 5000                    /* from one comparison with the register to the next */
#define RETRY_US 100000                  /* after an attempt that found no anchor */

/* The anchor: a word that no signal is likely to give, so far ahead of the DMA that it is there in time. The analog
 * output has read that part of the ring already (LIVE_PIPELINE_LAG_BYTES), and the observers read behind the DMA. */
#define MARKER 0x7F80087Fu
#define MARKER_AHEAD 256u                /* bytes into the next descriptor */
#define MARKER_CYCLES (250u * 240u)      /* a descriptor and the way to the marker take 109 us */
#define GLANCE_CYCLES 240u               /* longest time between two looks: 40 bytes */
#define ANCHOR_ATTEMPTS 4u               /* an interrupt may hide the moment */

/* Bytes that may still be on their way to memory: bursts of the DMA wait for the bus. */
#define LATE_BYTES 192u
#define EXACT_SAFE_BYTES (RAW_RING_BYTES - 512u)
#define DESCRIPTOR_SAFE_BYTES (RAW_RING_BYTES - 3u * CONTROL_BYTES)
#define DESCRIPTOR_SLACK 512u            /* the DMA may name the next descriptor a little early or late */

_Static_assert(CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ * 1000000u == RING_CLOCK_CYCLES * IQ_RATE_HZ &&
               IQ_RATE_HZ == RING_CLOCK_BYTES_US * 1000000u, "ring_clock.h is made for these two clocks");

static ring_clock_t s_clock;
static bool s_exact;
static uint32_t s_epoch;                 /* s_rx_epoch of the anchor */
static uint32_t s_last;                  /* by descriptors: never backwards */
static int64_t s_moved_us, s_checked_us, s_tried_us;
static uint32_t s_anchors;

bool ring_source_exact(void) { return s_exact && s_epoch == s_rx_epoch; }
uint32_t ring_source_anchors(void) { return s_anchors; }

static void set_limits(vc_source_t *src, bool exact)
{
    s_exact = exact;
    src->safe_bytes = exact ? EXACT_SAFE_BYTES : DESCRIPTOR_SAFE_BYTES;
    src->step_bytes = exact ? 0u : 4096u;
}

/* The descriptor that is being filled: the one before the named one, which is fetched ahead. Negative without a DMA. */
static int filling_node(void)
{
    const int count = s_rx_node_count;
    if (s_rx_dma_ch < 0 || count < 4) return -1;
    const int named = ring_node_index(AHB_DMA.channel[s_rx_dma_ch].in.in_dscr_bf0.val);
    return named < 0 ? -1 : named > 0 ? named - 1 : count - 1;
}

static uint32_t node_offset(int node) { return (uint32_t)(s_rx_nodes[node].buffer - s_raw_ring); }

/* Only what lies before the filling descriptor counts as written. The register gives the place in the ring, the
 * timer the turn, so that a pause longer than the ring cannot slip a whole turn. */
static uint32_t position_by_descriptor(void)
{
    const int64_t now = esp_timer_get_time();
    const int node = filling_node();
    if (node < 0) return s_last;
    const uint32_t bytes = ring_clock_nearest(ring_clock_bytes_by_time(&s_clock, now), node_offset(node), RAW_RING_BYTES);
    if ((int32_t)(bytes - s_last) > 0) {
        s_last = bytes;
        s_moved_us = now;
    }
    s_clock.time_bytes = s_last;
    s_clock.time_us = now;
    return s_last;
}

static uint32_t position_without_anchor(vc_source_t *src)
{
    if (s_exact) {                       /* the receive path was restarted or its clock slipped */
        s_moved_us = esp_timer_get_time();
        s_last = ring_clock_bytes_by_time(&s_clock, s_moved_us);   /* not behind what was already reported */
        s_tried_us = 0;
        set_limits(src, false);
    }
    return position_by_descriptor();
}

static IRAM_ATTR uint32_t write_position(void *ctx)
{
    if (!s_exact || s_epoch != s_rx_epoch) return position_without_anchor(ctx);
    return ring_clock_bytes(&s_clock, esp_cpu_get_cycle_count()) - LATE_BYTES;
}

static void read_clocks(uint32_t *cycle, int64_t *now_us)
{
    static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
    portENTER_CRITICAL(&mux);            /* an interrupt between the two would look like a sleep */
    *cycle = esp_cpu_get_cycle_count();
    *now_us = esp_timer_get_time();
    portEXIT_CRITICAL(&mux);
}

/* Watches the DMA overwrite a marker. Returns false when the moment was missed. */
static IRAM_ATTR bool see_marker_vanish(volatile uint32_t *marker, uint32_t *cycle)
{
    *marker = MARKER;
    const uint32_t start = esp_cpu_get_cycle_count();
    uint32_t seen = start;
    for (;;) {
        const bool there = *marker == MARKER;
        *cycle = esp_cpu_get_cycle_count();
        if (!there) return *cycle - seen <= GLANCE_CYCLES;
        seen = *cycle;
        if (seen - start > MARKER_CYCLES) return false;
    }
}

static bool find_anchor(vc_source_t *src)
{
    const uint32_t epoch = s_rx_epoch;
    for (unsigned attempt = 0; attempt < ANCHOR_ATTEMPTS; ++attempt) {
        const int node = filling_node();
        if (node < 0) return false;
        const uint32_t offset = (node_offset(node) + s_rx_nodes[node].length + MARKER_AHEAD) & (RAW_RING_BYTES - 4u);
        uint32_t vanished, cycle;
        int64_t now;
        if (!see_marker_vanish((volatile uint32_t *)(void *)&s_raw_ring[offset], &vanished)) continue;
        read_clocks(&cycle, &now);
        const uint32_t since = (cycle - vanished) / RING_CLOCK_CYCLES;
        const uint32_t estimate = ring_clock_bytes_by_time(&s_clock, now);
        ring_clock_set(&s_clock, ring_clock_nearest(estimate, offset + sizeof(uint32_t) + since, RAW_RING_BYTES), cycle, now);
        s_epoch = epoch;
        s_moved_us = s_checked_us = now;
        ++s_anchors;
        set_limits(src, true);
        return ring_source_exact();
    }
    return false;
}

/* Whether the register names a descriptor that fits the calculated position. */
static bool register_agrees(void)
{
    const uint32_t bytes = ring_clock_bytes(&s_clock, esp_cpu_get_cycle_count());
    const int node = filling_node();
    if (node < 0) return false;
    const uint32_t into = (bytes - node_offset(node) + DESCRIPTOR_SLACK) & (RAW_RING_BYTES - 1u);
    return into < s_rx_nodes[node].length + 2u * DESCRIPTOR_SLACK;
}

void ring_source_init(vc_source_t *src)
{
    const int64_t now = esp_timer_get_time();
    src->ring = s_raw_ring;
    src->mask = RAW_RING_BYTES - 1u;
    src->write_pos = write_position;
    src->ctx = src;
    set_limits(src, false);
    s_last = 0;
    ring_clock_set(&s_clock, 0, 0, now);
    s_moved_us = now;
    s_tried_us = now;
    (void)find_anchor(src);
}

bool ring_source_rested(vc_source_t *src)
{
    uint32_t cycle;
    int64_t now;
    read_clocks(&cycle, &now);
    if (ring_source_exact()) {
        ring_clock_woken(&s_clock, cycle, now);
        if (now - s_checked_us < CHECK_US) return true;
        s_checked_us = now;
        /* A task that ran between the two readings can only spoil one of them. */
        if (register_agrees() || register_agrees()) return true;
    }
    (void)position_without_anchor(src);
    if (now - s_moved_us > STALL_US) return false;
    if (now - s_tried_us > RETRY_US) {
        s_tried_us = now;
        (void)find_anchor(src);
    }
    return true;
}

/* The register points one descriptor ahead. Fill old and current laps with different bytes. */
#include <string.h>
#include "check.h"
#include "made_dma.h"
#include "snapshot.h"
#include "control_window.h"

#define PROBE_REGIONS 4u
#define PROBE_REGION_BYTES 64u
#define PROBE_BYTES (PROBE_REGIONS * PROBE_REGION_BYTES)
enum { NODES = 9, ADDRESS = 100, ENDPOINTS = 4092 };

uint8_t s_raw_ring[RAW_RING_BYTES];
ring_node_t s_rx_nodes[MAX_RING_DESCRIPTORS];
int s_rx_node_count = NODES, s_rx_dma_ch;
volatile uint32_t s_rx_epoch;
static struct {
    uint32_t calls, not_ready, source_invalid, pointer_invalid, lapped, timed_out, max_us, max_advance;
} s_control_copy;
static int cursor, calls, boundary, delay, moved;
static int64_t clock_us;

static void vTaskSuspendAll(void) {}
static int xTaskResumeAll(void) { return 0; }
static void sync_dma_m2c(const void *p, size_t n) { (void)p; (void)n; }

int64_t esp_timer_get_time(void) { return clock_us += delay; }
int ring_node_index(uint32_t address) { return address >= ADDRESS && address < ADDRESS + NODES ? (int)address - ADDRESS : -1; }

const made_dma_t *made_dma(void)
{
    static made_dma_t dma;
    int node = cursor;
    if (boundary && !calls) node = (node + NODES - 1) % NODES;
    if (calls >= (boundary ? 3 : 1) && moved) node = (node + moved) % NODES;
    ++calls;
    dma.channel[0].in.in_dscr_bf0.val = node < 0 ? 0 : ADDRESS + (node + 1) % NODES;
    return &dma;
}

/* Compiled directly from the assembled transport.c. */
#include "observer_copy.inc"

static uint8_t sample(unsigned at) { return (uint8_t)(at * 29u + (at >> 8) * 7u + (at >> 15) * 103u); }

static bool matches(const uint8_t *p, unsigned at, size_t n, unsigned step)
{
    for (size_t i = 0; i < n; ++i) if (p[i] != sample(at + i * step)) return false;
    return true;
}

static void layout(int first)
{
    for (int i = 0; i < NODES; ++i) {
        unsigned at = (i + first) % NODES * CONTROL_BYTES;
        unsigned left = RAW_RING_BYTES - at;
        s_rx_nodes[i] = (ring_node_t){s_raw_ring + at, left > CONTROL_BYTES ? CONTROL_BYTES : left};
    }
}

/* A window may end at descriptor zero. A full control block cannot come from the short tail. */
static unsigned bad_snapshot, bad_control, bad_probe, bad_sentinel, bad_scan, bad_boundary;

static void exercise(int first, int filling, unsigned into)
{
    uint8_t out[C5V4_LEVEL_SAMPLE_BYTES];
    unsigned end = 2 * RAW_RING_BYTES + filling * CONTROL_BYTES;
    unsigned latest = end - CONTROL_BYTES - (filling == 0 ? 32u : 0u);
    int expected = ((filling ? filling - 1 : NODES - 2) + NODES - first) % NODES;
    cursor = (filling + NODES - first) % NODES;
    for (unsigned i = 0; i < RAW_RING_BYTES; ++i)
        s_raw_ring[i] = sample(i + (i + 2 * RAW_RING_BYTES < end + into ? 2 : 1) * RAW_RING_BYTES);

    bad_snapshot += !copy_snapshot(out) || !matches(out, end - sizeof(out), sizeof(out), 1);
    bad_control += !copy_control_window(out, CONTROL_BYTES) || !matches(out, latest, CONTROL_BYTES, 1);
    int node = -1;
    bool valid = copy_probe_window(out, &node) && node == expected;
    static const unsigned pos[] = {512, 1536, 2560, 4028};
    for (unsigned i = 0; i < PROBE_REGIONS; ++i)
        valid = valid && matches(out + i * PROBE_REGION_BYTES, latest + pos[i], PROBE_REGION_BYTES, 1);
    bad_probe += !valid;
    bad_sentinel += !copy_sentinel_window(out) || !matches(out, latest + 1984, 64, 1);
    bad_scan += !copy_recent_endpoints(out, ENDPOINTS) || !matches(out, end - 2 * ENDPOINTS + 1, ENDPOINTS, 2);

    int64_t when;
    boundary = 1;
    moved = 1;   /* the register can change again immediately after the timed observation */
    calls = 0;
    bad_boundary += !copy_snapshot_at_boundary(out, &when) || !matches(out, end - sizeof(out), sizeof(out), 1);
    boundary = 0;
    moved = 0;
}

static void failures(void)
{
    uint8_t out[C5V4_LEVEL_SAMPLE_BYTES];
    layout(0);
    cursor = -1;
    CHECK(!copy_snapshot(out));
    CHECK(!copy_control_window(out, CONTROL_BYTES));
    CHECK(!copy_probe_window(out, NULL));
    CHECK(!copy_sentinel_window(out));
    CHECK(!copy_recent_endpoints(out, ENDPOINTS));
    cursor = 3;
    delay = 1000;
    CHECK(!copy_snapshot(out));
    CHECK(!copy_control_window(out, CONTROL_BYTES));
    CHECK(!copy_probe_window(out, NULL));
    CHECK(!copy_sentinel_window(out));
    CHECK(!copy_recent_endpoints(out, ENDPOINTS));
    delay = 1;
    moved = NODES - 1;
    calls = 0;
    CHECK(!copy_snapshot(out));
    calls = 0;
    CHECK(!copy_control_window(out, CONTROL_BYTES));
    calls = 0;
    CHECK(!copy_probe_window(out, NULL));
    calls = 0;
    CHECK(!copy_sentinel_window(out));
    calls = 0;
    CHECK(!copy_recent_endpoints(out, ENDPOINTS));
    moved = 0;
    CHECK(!copy_recent_endpoints(out, RAW_RING_BYTES / 4 + 1));
    s_rx_nodes[2].length--;
    CHECK(!copy_snapshot(out));
}

int main(void)
{
    delay = 1;
    unsigned n = 0;
    for (int first = 0; first < NODES; ++first) {
        layout(first);
        for (int k = 0; k < NODES; ++k) {
            unsigned length = k == NODES - 1 ? 32u : CONTROL_BYTES;
            for (unsigned fraction = 0; fraction <= 4; ++fraction) {
                exercise(first, k, (length - 1) * fraction / 4);
                ++n;
            }
        }
    }
    printf("%u placements, mismatches: AFC/snapshot %u control %u probe %u sentinel %u scan %u timed %u\n",
           n, bad_snapshot, bad_control, bad_probe, bad_sentinel, bad_scan, bad_boundary);
    CHECK(!bad_snapshot && !bad_control && !bad_probe && !bad_sentinel && !bad_scan && !bad_boundary);
    failures();
    return check_result("completed DMA windows");
}

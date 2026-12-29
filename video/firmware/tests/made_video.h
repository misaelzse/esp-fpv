/* A made-up NTSC or PAL transmitter, ring and clock for the tests of the USB video.
 *
 * The FM signal is written into the raw IQ ring as time passes. Every picture
 * line carries its own number in eight squares, then eight gray steps, so a
 * test reads from the pixels which line it was given. NTSC lines have a color
 * burst. Time passes with every look at the write position and with the counted
 * work of the CPU; other tasks take it away in bursts. */
#pragma once
#include <math.h>
#include <stdlib.h>
#include "vidcap.h"

#define MADE_RING 32768u
#define MADE_NODE 4092u                    /* bytes of a DMA descriptor */
#define MADE_RATE 40.0                     /* bytes a microsecond */
#define MADE_SQUARE 130.0                  /* samples; 16 squares are a row */
#define MADE_BLACK 10.0                    /* IRE */
#define MADE_WHITE 90.0
#define MADE_BURST 20.0                    /* IRE */
#define MADE_SUBCARRIER (3.579545 / MADE_RATE)   /* turns a sample; NTSC only */
#define MADE_LOOKUP_US .0875               /* 21 instructions at 240 MHz */
#define MADE_TAPS 5

typedef struct {
    double line;                            /* samples */
    double lines, before, pulses;           /* of a frame; from the start of a field to the first line; equalizing pulses before the broad ones */
    double active;                          /* first sample of a row behind the sync edge */
    unsigned first;                         /* number of picture line 0 in made_line_number() */
} made_standard_t;

static const made_standard_t made_ntsc = { MADE_RATE * 1e6 / 15734.264, 525.0, 0.0, 3.0, 388.0, 19u };
static const made_standard_t made_pal = { MADE_RATE * 1e6 / 15625.0, 625.0, 2.5, 2.5, 420.0, 24u };
static const made_standard_t *made_std = &made_ntsc;

typedef struct { double every_us, for_us, next_us; } made_burst_t;

static uint8_t made_ring[MADE_RING];
static double made_now_us, made_sigma;
static made_burst_t made_bursts[3];
static uint32_t made_until, made_lookups;

/* Line of a field that a place in the frame belongs to: 0 is the first of the vertical interval. */
static unsigned made_line_number(double sample)
{
    return (unsigned)fmod(floor(fmod(sample / made_std->line, made_std->lines)) + made_std->before, made_std->lines / 2.0);
}

static double made_ire(double sample)
{
    const made_standard_t *const m = made_std;
    const double line = fmod(sample / m->line, m->lines), field = fmod(line + m->before, m->lines / 2.0);
    const double half = fmod(line, .5) * m->line, at = fmod(line, 1.0) * m->line;
    if (field < 3.0 * m->pulses) return half < (field >= m->pulses && field < 2.0 * m->pulses ? 1084.0 : 92.0) ? -40.0 : 0.0;
    if (at < 188.0) return -40.0;
    if (m == &made_ntsc && at >= 212.0 && at < 312.0) return MADE_BURST * sin(2 * M_PI * MADE_SUBCARRIER * sample);
    if (at < m->active - 10.0 || at > m->active + 16.0 * MADE_SQUARE + 12.0) return 0.0;
#ifdef MADE_ACTIVE_IRE
    return MADE_ACTIVE_IRE((int)made_line_number(sample) - (int)m->first, (at - m->active) * 3.0 / 26.0);
#else
    const int square = (int)((at - m->active) / MADE_SQUARE);
    if (square < 8) return made_line_number(sample) >> (7 - square) & 1u ? MADE_WHITE : MADE_BLACK;
    return (square - 8) * 100.0 / 7.0;
#endif
}

/* One frame of the transmitter as phase steps, 65536 = one turn, so that a second of signal takes no minute to make. */
static const int32_t *made_frame(uint32_t *samples)
{
    static int32_t *step;
    static const made_standard_t *made_for;
    *samples = (uint32_t)(made_std->lines * made_std->line);
    if (made_for != made_std) {
        made_for = made_std;
        step = realloc(step, *samples * sizeof(*step));
        for (uint32_t k = 0; step && k < *samples; ++k)
            step[k] = (int32_t)lrint((-1.0 + made_ire(k) * .0475) / MADE_RATE * 65536.0);
    }
    return step;
}

static double made_gauss(void)
{
    const double u = (rand() + 1.0) / (RAND_MAX + 2.0), v = rand() / (double)RAND_MAX;
    return sqrt(-2.0 * log(u)) * cos(2 * M_PI * v);
}

/* Noise of unit power through a filter of about 14 MHz, as a receiver has it. */
static double made_filtered_noise(void)
{
    static const double tap[MADE_TAPS] = {.229, .459, .688, .459, .229};
    static double past[MADE_TAPS];
    double sum = 0;
    for (int k = MADE_TAPS - 1; k > 0; --k) past[k] = past[k - 1];
    past[0] = made_gauss();
    for (int k = 0; k < MADE_TAPS; ++k) sum += tap[k] * past[k];
    return sum;
}

#define MADE_NOISES 65536u
static float made_noise(int axis)
{
    static float noise[MADE_NOISES];
    static uint32_t at, step = 1;
    if (noise[0] == 0.0f) for (uint32_t k = 0; k < MADE_NOISES; ++k) noise[k] = (float)made_filtered_noise();
    /* I and Q read half the table apart, and go on from another place now and then: no pattern repeats line by line. */
    if (axis == 0 && (++step & 1023u) == 0) at = (uint32_t)rand();
    if (axis == 0) ++at;
    return noise[(at + (uint32_t)axis * MADE_NOISES / 2u) % MADE_NOISES] * (float)made_sigma;
}

static unsigned made_quantize(float v)
{
    const int q = (int)floorf(v);
    return (unsigned)(q < -8 ? -8 : q > 7 ? 7 : q) & 15u;
}

static void made_signal(uint32_t end)
{
    static float wave[4096];
    static uint32_t phase;
    uint32_t samples;
    const int32_t *step = made_frame(&samples);
    if (wave[0] == 0.0f) for (int k = 0; k < 4096; ++k) wave[k] = (float)(5.0 * cos(2 * M_PI * k / 4096.0));
    for (; (int32_t)(end - made_until) > 0; ++made_until) {
        phase += (uint32_t)step[made_until % samples];
        const uint32_t at = phase >> 4;
        made_ring[made_until & (MADE_RING - 1u)] =
            (uint8_t)(made_quantize(wave[at & 4095u] + made_noise(0)) << 4 |
                      made_quantize(wave[(at - 1024u) & 4095u] + made_noise(1)));
    }
}

static void made_pass(double us)
{
    made_now_us += us;
    for (unsigned k = 0; k < 3; ++k)
        if (made_bursts[k].every_us > 0 && made_now_us >= made_bursts[k].next_us) {
            made_now_us += made_bursts[k].for_us;
            made_bursts[k].next_us = made_now_us + made_bursts[k].every_us;
        }
}

static uint32_t made_write_pos(void *ctx)
{
    (void)ctx;
    made_pass(.15 + (vc_lookups - made_lookups) * MADE_LOOKUP_US);
    made_lookups = vc_lookups;
    const uint32_t pos = (uint32_t)(made_now_us * MADE_RATE / MADE_NODE) * MADE_NODE;
    made_signal(pos + MADE_NODE);
    return pos;
}

#define MADE_LATE 192u                     /* bytes that may be on their way to memory */

/* The position as ring_source.c gives it with an anchor. */
static uint32_t made_exact_pos(void *ctx)
{
    (void)made_write_pos(ctx);
    const uint32_t pos = (uint32_t)(made_now_us * MADE_RATE);
    made_signal(pos);
    return pos - MADE_LATE;
}

static double made_rested_us;              /* end of the last wait of the video task */

static bool made_idle(void *ctx)
{
    (void)ctx;
    made_rested_us = made_now_us;
    return true;
}

typedef enum {
    MADE_ALONE,
    MADE_GAIN,                      /* the gain tasks, which run above the video */
    MADE_ALL                        /* also a task that takes 19 ms in one piece: 40 % of the CPU in all */
} made_load_t;

/* db: signal over noise in the band of the receiver. exact: position from the cycle counter, else by descriptors. */
static vc_source_t made_start(const made_standard_t *standard, double db, made_load_t load, bool exact)
{
    srand(1);
    made_std = standard;
    made_now_us = made_rested_us = 5000;
    made_until = (uint32_t)(made_now_us * MADE_RATE) - MADE_RING;
    made_lookups = vc_lookups;
    made_sigma = 5.0 / sqrt(2.0 * pow(10.0, db / 10.0));
    const made_burst_t none = {0, 0, 0};
    made_bursts[0] = load >= MADE_GAIN ? (made_burst_t){1000, 25, 5100} : none;      /* gain_fast */
    made_bursts[1] = load >= MADE_GAIN ? (made_burst_t){2000, 200, 5900} : none;     /* gain_obs */
    made_bursts[2] = load == MADE_ALL ? (made_burst_t){50000, 19000, 12000} : none;
    return (vc_source_t){ .ring = made_ring, .mask = MADE_RING - 1u,
                          .safe_bytes = exact ? MADE_RING - 512u : MADE_RING - 3u * MADE_NODE,
                          .step_bytes = exact ? 0u : 4096u,
                          .write_pos = exact ? made_exact_pos : made_write_pos, .idle = made_idle };
}

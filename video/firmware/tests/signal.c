/* The USB video from a made-up transmitter to the packets, with noise, other
 * tasks and a slow port. Prints the rate; fails on rows at the wrong place,
 * wrong greys and low rates. ../test.sh builds and runs it.
 *
 * With a file name the packets of the second trial are kept there, as the
 * viewer receives them. */
#include <stdio.h>
#include <string.h>
#include "made_video.h"
#include "vstream.h"

#define PORT_RING 2048.0

typedef struct {
    const char *name;
    const made_standard_t *standard;
    double db;                      /* signal over noise */
    bool busy;                      /* other tasks run */
    double port;                    /* bytes a microsecond = MB/s */
    unsigned size;
    bool test;
    double rate_min;                /* pictures a second */
    double misplaced_max;           /* part of the rows */
    double error_max;               /* RMS of the grey steps, IRE */
} trial_t;

static struct {
    double fill, at_us, port;
    unsigned rows, misplaced, unread, seen[VS_ROWS_MAX];
    double square, greys;
    FILE *file;
} port;

static const vm_size_t *s_size;

static double pixel(const uint8_t *pixels, bool four_bit, unsigned x)
{
    return four_bit ? (pixels[x / 2] >> (x & 1 ? 0 : 4) & 15) * 100.0 / 15.0 : pixels[x] * 100.0 / 255.0;
}

static double square_mean(const uint8_t *pixels, bool four_bit, unsigned width, unsigned square)
{
    const unsigned size = width / 16u;
    double sum = 0;
    for (unsigned x = size / 5u; x < size - size / 5u; ++x) sum += pixel(pixels, four_bit, square * size + x);
    return sum / (size - 2u * (size / 5u));
}

static void judge(const uint8_t *packet)
{
    const bool four_bit = packet[2] & VS_FLAG_4BIT;
    const unsigned row = packet[4] | packet[5] << 8, width = packet[6] | packet[7] << 8;
    const uint8_t *pixels = packet + VS_HEADER;
    unsigned number = 0;
    for (unsigned k = 0; k < 8; ++k) number = number << 1 | (square_mean(pixels, four_bit, width, k) > 50.0);
    const unsigned line = (number - made_std->first) & 255u;     /* the squares hold eight bits; PAL has more lines */
    ++port.rows;
    ++port.seen[row];
    port.misplaced += vm_row(s_size, line) != (int)row && vm_row(s_size, line + 256u) != (int)row;
    for (unsigned k = 0; k < 8; ++k) {
        const double off = square_mean(pixels, four_bit, width, 8u + k) - k * 100.0 / 7.0;
        port.square += off * off;
        ++port.greys;
    }
}

static bool sink(void *ctx, const uint8_t *packet, size_t bytes)
{
    const trial_t *trial = ctx;
    made_pass(3.0);                                              /* a call of the driver */
    const double drained = (made_now_us - port.at_us) * trial->port;
    port.fill = port.fill > drained ? port.fill - drained : 0;
    port.at_us = made_now_us;
    if (port.fill + (double)bytes > PORT_RING) return false;
    port.fill += (double)bytes;
    made_pass((900.0 + 10.0 * (double)bytes) / 240.0 + 8.0 * (double)bytes / 64.0);   /* checksum, copy, interrupts */
    if (!trial->test) judge(packet);
    else ++port.rows;
    if (port.file) fwrite(packet, 1, bytes, port.file);
    return true;
}

static bool run(const trial_t *trial, FILE *file)
{
    static vs_t s;
    const double seconds = 2.0;
    memset(&port, 0, sizeof(port));
    port.file = file;
    const vc_source_t src = made_start(trial->standard, trial->db, trial->busy);
    vc_config_t cfg;
    vc_default_config(&cfg);
    s_size = &vm_sizes[trial->size];
    vs_init(&s, &src, &cfg, (vs_sink_t){ sink, (void *)trial }, s_size, true, trial->test);
    const double began = made_now_us;
    double yielded = began;
    while (made_now_us - began < seconds * 1e6) {
        const int r = vs_step(&s);
        made_pass(.5);
        if ((r < 0 && r != VC_NO_ROW) || vs_time_to_sleep(&s) || made_now_us - yielded > 40000.0) {
            made_now_us = (floor(made_now_us / 1000.0) + 1.0) * 1000.0;            /* to the next tick */
            yielded = made_now_us;
        }
    }
    const unsigned height = vm_height(s_size, trial->standard == &made_pal);
    const double rate = port.rows / seconds / height, misplaced = port.rows ? (double)port.misplaced / port.rows : 1.0;
    const double error = port.greys ? sqrt(port.square / port.greys) : 0;
    unsigned missing = 0;
    for (unsigned row = 0; row < height && !trial->test; ++row) missing += !port.seen[row];
    const bool good = rate >= trial->rate_min && missing == 0 && error <= trial->error_max &&
                      (trial->test || misplaced <= trial->misplaced_max);
    const vc_counters_t *n = &s.trk.n;
    printf("%-4s %-34s %5.1f pictures/s %6.0f kB/s  misplaced %5.2f%% missing %u grey error %4.1f IRE | looks %u misses %u"
           " coasted %u fields %u locks %u full %u stale %u\n", good ? "ok" : "FAIL", trial->name, rate,
           s.n.bytes / seconds / 1000.0, trial->test ? 0.0 : misplaced * 100.0, missing, error, n->looks, n->edge_misses,
           n->coasted, n->fields, n->locks, s.n.full, s.n.stale);
    return good;
}

int main(int argc, char **argv)
{
    static const trial_t trials[] = {
        { "fast, 31 dB, free port",       &made_ntsc, 31, true,  1.20, VM_FAST,   false, 35, .001, 6 },
        { "fast, 31 dB, 450 kB/s",        &made_ntsc, 31, true,  .450, VM_FAST,   false, 30, .001, 6 },
        { "fast, 31 dB, 300 kB/s",        &made_ntsc, 31, true,  .300, VM_FAST,   false, 20, .001, 6 },
        { "fast, 10 dB, 450 kB/s",        &made_ntsc, 10, true,  .450, VM_FAST,   false, 30, .001, 6 },
        { "fast,  6 dB, 450 kB/s",        &made_ntsc,  6, true,  .450, VM_FAST,   false, 25, .02, 12 },
        { "fast, 31 dB, no other task",   &made_ntsc, 31, false, .450, VM_FAST,   false, 35, .001, 6 },
        { "normal, 31 dB, 450 kB/s",      &made_ntsc, 31, true,  .450, VM_NORMAL, false, 14, .001, 6 },
        { "sharp, 31 dB, 450 kB/s",       &made_ntsc, 31, true,  .450, VM_SHARP,  false,  8, .001, 6 },
        { "sharp, 10 dB, 450 kB/s",       &made_ntsc, 10, true,  .450, VM_SHARP,  false,  8, .001, 6 },
        { "PAL fast, 31 dB, 450 kB/s",    &made_pal,  31, true,  .450, VM_FAST,   false, 25, .001, 6 },
        { "PAL normal, 10 dB, 450 kB/s",  &made_pal,  10, true,  .450, VM_NORMAL, false, 11, .001, 6 },
        { "test picture, fast, 450 kB/s", &made_ntsc, 31, true,  .450, VM_FAST,   true,  30, 0, 0 },
    };
    vc_init();
    bool good = true;
    for (unsigned k = 0; k < sizeof(trials) / sizeof(trials[0]); ++k) {
        FILE *file = argc > 1 && k == 1 ? fopen(argv[1], "wb") : NULL;
        good &= run(&trials[k], file);
        if (file) fclose(file);
    }
    return good ? 0 : 1;
}

/* The USB video from a made-up transmitter to the packets, with noise, other tasks and a slow port. Prints what
 * arrives; fails on rows at the wrong place, wrong grays, color in a gray picture, holes and low rates.
 *
 * With a file name the packets of the second trial are kept there, as the viewer receives them. */
#include <string.h>
#include "check.h"
#include "made_video.h"
#include "vstream.h"

#define PORT_RING 2048.0
#define SECONDS 2.0

typedef struct {
    const made_standard_t *standard;
    double db;                          /* signal over noise */
    made_load_t load;
    bool exact;                         /* write position from the cycle counter, else by descriptors */
    double port;                        /* bytes a microsecond = MB/s */
} conditions_t;

typedef struct {
    double rate_min;                    /* pictures a second by rows; color takes an eighth of the bytes at the size fast */
    double complete_min;                /* part of the pictures that have every row */
    double misplaced_max;               /* part of the rows */
    double error_max;                   /* RMS of the gray steps, IRE */
} limits_t;

typedef struct {
    const char *name;
    unsigned size;
    conditions_t with;
    limits_t limits;
    bool test_picture;
} trial_t;

/* What the program at the other end of the cable gets. */
static struct {
    double fill, at_us;                 /* bytes in the port, and when that was */
    unsigned rows, seen[VS_ROWS_MAX], misplaced;
    unsigned color_rows, tinted;        /* tinted: cells that show a color */
    unsigned number, pictures, complete, rows_of_picture;
    bool have[VS_ROWS_MAX];             /* rows of the present picture */
    double error_squares, steps;
    FILE *file;
} s_viewer;

static const vm_size_t *s_size;

static double pixel(const uint8_t *pixels, bool four_bit, unsigned x)
{
    return four_bit ? (pixels[x / 2] >> (x & 1 ? 0 : 4) & 15) * 100.0 / 15.0 : pixels[x] * 100.0 / 255.0;
}

/* Mean of the inner part of one of the 16 squares of a row, IRE. */
static double square_mean(const uint8_t *pixels, bool four_bit, unsigned width, unsigned square)
{
    const unsigned size = width / 16u;
    double sum = 0;
    for (unsigned x = size / 5u; x < size - size / 5u; ++x) sum += pixel(pixels, four_bit, square * size + x);
    return sum / (size - 2u * (size / 5u));
}

/* The left half of a row names its line in bits, the right half holds the gray steps. */
static void judge_brightness(const uint8_t *packet)
{
    const bool four_bit = packet[2] & VS_FLAG_4BIT;
    const unsigned row = packet[4] | packet[5] << 8, width = packet[6] | packet[7] << 8;
    const uint8_t *pixels = packet + VS_HEADER;
    unsigned number = 0;
    for (unsigned k = 0; k < 8; ++k) number = number << 1 | (square_mean(pixels, four_bit, width, k) > 50.0);
    const unsigned line = (number - made_std->first) & 255u;     /* the squares hold eight bits; PAL has more lines */
    s_viewer.misplaced += vm_row(s_size, line) != (int)row && vm_row(s_size, line + 256u) != (int)row;
    for (unsigned k = 0; k < 8; ++k) {
        const double off = square_mean(pixels, four_bit, width, 8u + k) - k * 100.0 / 7.0;
        s_viewer.error_squares += off * off;
        ++s_viewer.steps;
    }
}

/* The made-up picture is gray: only the edges of its squares may look like color. */
static void judge_color(const uint8_t *packet)
{
    ++s_viewer.color_rows;
    for (unsigned k = 0; k < VC_CHROMA_CELLS; ++k) {
        const int cb = (packet[VS_HEADER + k] >> 4) - 8, cr = (packet[VS_HEADER + k] & 15) - 8;
        s_viewer.tinted += cb * cb + cr * cr > 4;
    }
}

static void count_row(const uint8_t *packet)
{
    const unsigned row = packet[4] | packet[5] << 8, height = packet[8] | packet[9] << 8;
    ++s_viewer.rows;
    ++s_viewer.seen[row];
    if (packet[3] != s_viewer.number) {
        ++s_viewer.pictures;
        memset(s_viewer.have, 0, sizeof(s_viewer.have));
        s_viewer.rows_of_picture = 0;
        s_viewer.number = packet[3];
    }
    if (s_viewer.have[row]) return;
    s_viewer.have[row] = true;
    s_viewer.complete += ++s_viewer.rows_of_picture == height;
}

static bool sink(void *ctx, const uint8_t *packet, size_t bytes)
{
    const trial_t *trial = ctx;
    made_pass(3.0);                                              /* the call itself */
    const double drained = (made_now_us - s_viewer.at_us) * trial->with.port;
    s_viewer.fill = s_viewer.fill > drained ? s_viewer.fill - drained : 0;
    s_viewer.at_us = made_now_us;
    if (s_viewer.fill + (double)bytes > PORT_RING) return false;
    s_viewer.fill += (double)bytes;
    made_pass((900.0 + 10.0 * (double)bytes) / 240.0 + 8.0 * (double)bytes / 64.0);   /* checksum, copy, interrupts */
    if (packet[2] & VS_FLAG_COLOR) {
        judge_color(packet);
    } else {
        count_row(packet);
        if (!trial->test_picture) judge_brightness(packet);
    }
    if (s_viewer.file) fwrite(packet, 1, bytes, s_viewer.file);
    return true;
}

static void sleep_to_next_tick(void) { made_now_us = made_rested_us = (floor(made_now_us / 1000.0) + 1.0) * 1000.0; }

/* The loop of usb_video.c with its pauses. */
static void run(vs_t *s, const trial_t *trial)
{
    static vc_source_t source;
    source = made_start(trial->with.standard, trial->with.db, trial->with.load, trial->with.exact);
    vc_config_t cfg;
    vc_default_config(&cfg);
    s_size = &vm_sizes[trial->size];
    vs_init(s, &source, &cfg, (vs_sink_t){ sink, (void *)trial }, s_size, true, trial->test_picture);
    for (const double end = made_now_us + SECONDS * 1e6; made_now_us < end;) {
        const int r = vs_step(s);
        made_pass(.5);
        const double busy_us = made_now_us - made_rested_us;
        if ((r < 0 && r != VC_NO_ROW) || (busy_us > 500.0 && vs_time_to_sleep(s))) sleep_to_next_tick();
        else if (busy_us > 3000.0) made_rested_us = made_now_us += 400.0;
    }
}

static double part(double some, double all) { return all > 0 ? some / all : 0; }

static void check_trial(const trial_t *trial, FILE *file)
{
    static vs_t s;
    memset(&s_viewer, 0, sizeof(s_viewer));
    s_viewer.file = file;
    run(&s, trial);

    const unsigned height = vm_height(s_size, trial->with.standard == &made_pal), failures = s_failures;
    const double rate = s_viewer.rows / SECONDS / height;
    const double misplaced = part(s_viewer.misplaced, s_viewer.rows), complete = part(s_viewer.complete, s_viewer.pictures);
    const double error = sqrt(part(s_viewer.error_squares, s_viewer.steps));
    const double tinted = part(s_viewer.tinted, s_viewer.color_rows * VC_CHROMA_CELLS);
    unsigned missing = 0;
    for (unsigned row = 0; row < height; ++row) missing += !s_viewer.seen[row];
    CHECK(rate >= trial->limits.rate_min);
    CHECK(complete >= trial->limits.complete_min);
    CHECK(missing == 0);
    CHECK(misplaced <= trial->limits.misplaced_max);
    CHECK(error <= trial->limits.error_max);
    CHECK(tinted <= (trial->with.db > 20 ? .1 : .6));
    CHECK(!trial->with.exact || s.trk.n.coasted < 60);           /* no line is skipped but in the pauses of the blanking */
    printf("%-4s %-30s %5.1f pictures/s by rows, %5.1f complete, %5.0f kB/s, misplaced %.2f%%, gray error %.1f IRE, "
           "tinted %.1f%%, skipped lines %u\n", s_failures == failures ? "ok" : "FAIL", trial->name, rate,
           s_viewer.complete / SECONDS, s.n.bytes / SECONDS / 1000.0, misplaced * 100.0, error, tinted * 100.0,
           (unsigned)s.trk.n.coasted);
}

int main(int argc, char **argv)
{
    /*  name, size, { standard, dB, load, exact, port }, { pictures/s, complete, misplaced, gray error } */
    static const trial_t trials[] = {
        { "fast, 31 dB, free port",       VM_FAST,   { &made_ntsc, 31, MADE_ALL,   false, 1.20 }, { 35, 0,   .001, 6 },  false },
        { "fast, 31 dB, 450 kB/s",        VM_FAST,   { &made_ntsc, 31, MADE_ALL,   false, .450 }, { 26, 0,   .001, 6 },  false },
        { "fast, 31 dB, 300 kB/s",        VM_FAST,   { &made_ntsc, 31, MADE_ALL,   false, .300 }, { 18, 0,   .001, 6 },  false },
        { "fast, 10 dB, 450 kB/s",        VM_FAST,   { &made_ntsc, 10, MADE_ALL,   false, .450 }, { 26, 0,   .001, 6 },  false },
        { "fast,  6 dB, 450 kB/s",        VM_FAST,   { &made_ntsc,  6, MADE_ALL,   false, .450 }, { 25, 0,   .02,  12 }, false },
        { "fast, 31 dB, no other task",   VM_FAST,   { &made_ntsc, 31, MADE_ALONE, false, .450 }, { 35, 0,   .001, 6 },  false },
        { "normal, 31 dB, 450 kB/s",      VM_NORMAL, { &made_ntsc, 31, MADE_ALL,   false, .450 }, { 14, 0,   .001, 6 },  false },
        { "sharp, 31 dB, 450 kB/s",       VM_SHARP,  { &made_ntsc, 31, MADE_ALL,   false, .450 }, {  8, 0,   .001, 6 },  false },
        { "sharp, 10 dB, 450 kB/s",       VM_SHARP,  { &made_ntsc, 10, MADE_ALL,   false, .450 }, {  8, 0,   .001, 6 },  false },
        { "fast, exact, 1100 kB/s",       VM_FAST,   { &made_ntsc, 31, MADE_GAIN,  true,  1.10 }, { 59, .95, .001, 6 },  false },
        { "normal, exact, 1100 kB/s",     VM_NORMAL, { &made_ntsc, 31, MADE_GAIN,  true,  1.10 }, { 29, .95, .001, 6 },  false },
        { "normal, exact, 740 kB/s",      VM_NORMAL, { &made_ntsc, 31, MADE_GAIN,  true,  .740 }, { 29, .95, .001, 6 },  false },
        { "sharp, exact, 1100 kB/s",      VM_SHARP,  { &made_ntsc, 31, MADE_GAIN,  true,  1.10 }, { 19, .9,  .001, 6 },  false },
        { "PAL fast, exact, 1100 kB/s",   VM_FAST,   { &made_pal,  31, MADE_GAIN,  true,  1.10 }, { 49, .95, .001, 6 },  false },
        { "PAL normal, exact, 1100 kB/s", VM_NORMAL, { &made_pal,  31, MADE_GAIN,  true,  1.10 }, { 24, .95, .001, 6 },  false },
        { "PAL fast, 31 dB, 450 kB/s",    VM_FAST,   { &made_pal,  31, MADE_ALL,   false, .450 }, { 25, 0,   .001, 6 },  false },
        { "PAL normal, 10 dB, 450 kB/s",  VM_NORMAL, { &made_pal,  10, MADE_ALL,   false, .450 }, { 11, 0,   .001, 6 },  false },
        { "test picture, 450 kB/s",       VM_FAST,   { &made_ntsc, 31, MADE_ALL,   false, .450 }, { 30, 0,   0,    0 },  true },
    };
    vc_init();
    for (unsigned k = 0; k < sizeof(trials) / sizeof(trials[0]); ++k) {
        FILE *file = argc > 1 && k == 1 ? fopen(argv[1], "wb") : NULL;
        check_trial(&trials[k], file);
        if (file) fclose(file);
    }
    return check_result("video from the signal to the packets");
}

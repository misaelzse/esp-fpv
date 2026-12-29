/* The measurement of the frequency control against that of C5VRX: the changes to afc.h save time, and every field
 * of the result must stay equal. The windows hold lines of both standards and polarities, with noise, bursts,
 * tuning errors and changes of amplitude, and also samples without a signal.
 * afc_version.c gives both functions their names. */
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include "afc.h"
#include "check.h"

#define TURN 6.283185307179586
#define RATE_HZ 40e6
#define WINDOWS 20000u
#define WINDOW_MAX 8190u

afc2_result_t measure_original(const uint8_t *samples, size_t bytes);
afc2_result_t measure_changed(const uint8_t *samples, size_t bytes);

typedef struct {
    double period;                            /* of a line, samples */
    double amplitude, step;                   /* steps of the converter; factor for the second half of the window */
    double noise;
    double offset_hz;                         /* tuning error */
    double burst_hz, subcarrier_hz;           /* deviation and frequency of the color burst */
    int polarity;
} signal_t;

static double uniform(void) { return (rand() + .5) / (RAND_MAX + 1.0); }
static double range(double low, double high) { return low + (high - low) * uniform(); }
static double gauss(void) { return sqrt(-2.0 * log(uniform())) * cos(TURN * uniform()); }
static bool one_in(int n) { return rand() % n == 0; }

static unsigned quantized(double v) { return (unsigned)(int)fmax(-8, fmin(7, floor(v))) & 15u; }

static signal_t any_signal(void)
{
    const bool pal = one_in(2);
    return (signal_t){
        .period = one_in(10) ? range(2400, 2700) : pal ? 2560.0 : 2542.2,
        .amplitude = one_in(8) ? range(0, 1.5) : range(1, 9),
        .step = one_in(5) ? range(.2, 2) : 1,
        .noise = one_in(3) ? range(0, 4) : range(0, 1),
        .offset_hz = range(-1.5e6, 1.5e6),
        .burst_hz = one_in(3) ? 0 : range(0, 1.2e6),
        .subcarrier_hz = pal ? 4.43361875e6 : 3.579545e6,
        .polarity = one_in(4) ? -1 : 1,
    };
}

static double frequency(const signal_t *g, double at, double seconds, double picture_hz)
{
    const double burst = at > 228 && at < 328 ? g->burst_hz * sin(TURN * g->subcarrier_hz * seconds) : 0;
    const double line = at < 188 ? -2.914e6 : at < 400 || at > g->period - 60 ? -1e6 : picture_hz + 1e6 * sin(at / 40);
    return g->polarity * (line + burst) + g->offset_hz;
}

static void make_window(const signal_t *g, uint8_t *samples, size_t bytes)
{
    double phase = TURN * uniform();
    const double start = range(0, g->period), picture_hz = range(-1e6, 3e6);
    for (size_t k = 0; k < bytes; ++k) {
        phase += TURN * frequency(g, fmod((double)k + start, g->period), (double)k / RATE_HZ, picture_hz) / RATE_HZ;
        const double amplitude = k > bytes / 2 ? g->amplitude * g->step : g->amplitude;
        samples[k] = (uint8_t)(quantized(amplitude * cos(phase) + g->noise * gauss()) << 4 |
                               quantized(amplitude * sin(phase) + g->noise * gauss()));
    }
}

static bool equal(const afc2_result_t *a, const afc2_result_t *b)
{
    return a->lines == b->lines && a->polarity == b->polarity && a->sync_khz == b->sync_khz && a->porch_khz == b->porch_khz &&
           a->sync_pairs == b->sync_pairs && a->porch_pairs == b->porch_pairs && a->standard == b->standard &&
           a->burst_x10 == b->burst_x10 && a->period_40m == b->period_40m && a->width_40m == b->width_40m &&
           a->sync_sum == b->sync_sum && a->porch_sum == b->porch_sum && a->sync_sq == b->sync_sq && a->porch_sq == b->porch_sq &&
           a->snr_x10 == b->snr_x10;
}

int main(void)
{
    static const size_t sizes[] = {WINDOW_MAX, WINDOW_MAX, WINDOW_MAX, 4092, 4096, 2000, 700, 300};
    static uint8_t samples[WINDOW_MAX];
    unsigned different = 0, with_lines = 0, with_burst = 0;
    srand(1);
    for (unsigned k = 0; k < WINDOWS; ++k) {
        const size_t bytes = sizes[(unsigned)rand() % (sizeof(sizes) / sizeof(*sizes))];
        const signal_t g = any_signal();
        if (one_in(50)) memset(samples, rand() & 255, bytes);
        else if (one_in(20)) for (size_t j = 0; j < bytes; ++j) samples[j] = (uint8_t)(rand() >> 7);
        else make_window(&g, samples, bytes);
        const afc2_result_t original = measure_original(samples, bytes), changed = measure_changed(samples, bytes);
        different += !equal(&original, &changed);
        with_lines += original.lines > 0;
        with_burst += original.burst_x10 > 0;
    }
    CHECK(different == 0);
    CHECK(with_lines > WINDOWS / 4 && with_burst > WINDOWS / 10 && with_lines < WINDOWS * 9 / 10);
    printf("%u windows, %u with lines, %u with a burst, %u different\n", WINDOWS, with_lines, with_burst, different);
    return check_result("frequency measurement as in C5VRX");
}

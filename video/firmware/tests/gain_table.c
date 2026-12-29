/* The quality table of the gain control (agc.c) against its definition, with a logarithm for every entry.
 * agc.c keeps parts of the calculation, so that a new row costs little. */
#include <math.h>
#include <stdlib.h>
#include "agc.h"
#include "check.h"
#include "level_quality.h"

#define EDGE_CN_DB 6                  /* at or below this C/N a lower row is worth less than the top one */
#define TABLES 300u

/* Place of x on an axis: *at is the lower step, the result the part of the way to the next one. */
static double on_axis(const int16_t *axis, int steps, double x, int *at)
{
    *at = 0;
    if (x <= axis[0]) return 0;
    while (*at < steps - 2 && x >= axis[*at + 1]) ++*at;
    return x >= axis[steps - 1] ? 1 : (x - axis[*at]) / (axis[*at + 1] - axis[*at]);
}

static double between(double from, double to, double part) { return from * (1 - part) + to * part; }

/* level_db: of the carrier at the top row. row_db: how far the row lies under it. noise_top: power there. */
static double defined_quality(double level_db, double row_db, double noise_top)
{
    const double carrier = pow(10, (level_db + row_db) / 10), noise = noise_top * pow(10, row_db / 10);
    const double rms_x100 = 100 * sqrt(carrier + noise);
    if (rms_x100 >= level_q_rms_x100[LEVEL_Q_RMS - 1]) return 0;
    int c, r;
    const double to_cn = on_axis(level_q_cn_x10, LEVEL_Q_CNS, 100 * log10(carrier / noise + 1e-9), &c);
    const double to_rms = on_axis(level_q_rms_x100, LEVEL_Q_RMS, rms_x100, &r);
    const double q = between(between(level_q[c][r], level_q[c][r + 1], to_rms),
                             between(level_q[c + 1][r], level_q[c + 1][r + 1], to_rms), to_cn);
    return rms_x100 < level_q_rms_x100[0] ? q * rms_x100 / level_q_rms_x100[0] : q;
}

static double expected(const agc_level_t *a, unsigned home, unsigned bin, double noise_top)
{
    const double level_db = AGC_LMIN_DB + (bin + .5) * AGC_BIN_DB - a->target_db;
    const double q = defined_quality(level_db, a->rel_q8[a->home[home]] / 256.0, noise_top);
    if (!home || level_db > 10 * log10(noise_top) + EDGE_CN_DB) return q;
    const double top = defined_quality(level_db, a->rel_q8[a->home[0]] / 256.0, noise_top);
    return fmin(q, floor(top + .5) - home);
}

int main(void)
{
    static agc_level_t a;
    unsigned entries = 0, wrong = 0;
    double worst = 0;
    srand(1);
    for (unsigned table = 0; table < TABLES; ++table) {
        int16_t row_db_q8[DG_STATES];
        int sum = 0;
        for (unsigned k = 0; k < DG_STATES; ++k) row_db_q8[k] = (int16_t)(sum += rand() % 450);
        const uint16_t noise_x16 = (uint16_t)(20 + rand() % 2000);
        agc_level_reset(&a, row_db_q8, (uint8_t)(DG_STATES - 1), noise_x16);
        agc_level_options(&a, true, 0, (int)(table % 3u) * 3 - 3, 0);
        for (unsigned home = 0; home < a.homes; ++home)
            for (unsigned bin = 0; bin < AGC_BINS; ++bin) {
                const double off = fabs(expected(&a, home, bin, noise_x16 / 16.0) - a.quality[home][bin]);
                ++entries;
                wrong += off > .501;                          /* the table holds whole numbers */
                worst = fmax(worst, off);
            }
    }
    CHECK(entries > 100000);
    CHECK(wrong == 0);
    printf("%u entries, largest difference %.3f\n", entries, worst);
    return check_result("table of the gain control");
}

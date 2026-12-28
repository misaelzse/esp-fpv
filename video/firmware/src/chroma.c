/* chroma: raw IQ line -> color cells. See chroma.h.
 *
 * Burst steps span 75 ns, picture steps 100 ns. Two least-squares projections
 * (sine, cosine) share a 32-bit multiply. Each set of weights sums to zero. With
 * a sum of absolute weights <= 254 a signed lane stays within int16 bounds.
 * tests/chroma_tables.py derives the tables from the subcarrier frequencies. */
#include "chroma.h"
#define TAPS 6
#ifdef ESP_PLATFORM
#define COLOR_HOT __attribute__((section(".iram1.chromarow"),noinline))
#define COLOR_DATA __attribute__((section(".dram1.chromatab")))
#else
#define COLOR_HOT
#define COLOR_DATA
#endif

typedef struct {
    uint32_t burst[26], col[TAPS];
    int16_t rot[4], step[2];
} basis_t;

static const basis_t tables[2] COLOR_DATA = {
    { .burst = {
        0x00060007u, 0xfff80006u, 0xfffafff8u, 0x0008fffcu,
        0x00030009u, 0xfff70001u, 0xfffffff6u, 0x000a0001u,
        0xfffe0009u, 0xfff6fffdu, 0x0003fff7u, 0x00080005u,
        0xfffa0008u, 0xfff8fff9u, 0x0007fffau, 0x00050008u,
        0xfff70004u, 0xfffcfff7u, 0x0008fffeu, 0x0001000au,
        0xfff60000u, 0x0000fff7u, 0x00090002u,
        0xfffd0009u, 0xfff7fffcu, 0x0005fff8u
    }, .col = {
        0x00130019u, 0xffdaffedu, 0x002affcau,
        0xffee0042u, 0xffd9ffeeu, 0x001f0000u
    }, .rot = {-3768, 15945, -3768, 15945}, .step = {-9344, -13458} },
    { .burst = {
        0x00050009u, 0xfff60000u, 0x0004fff6u, 0x00050009u,
        0xfff60000u, 0x0004fff6u, 0x00050008u, 0xfff60000u,
        0x0004fff6u, 0x00050008u, 0xfff60001u, 0x0004fff6u,
        0x00060008u, 0xfff60001u, 0x0004fff6u, 0x00060008u,
        0xfff60001u, 0x0004fff6u, 0x00060008u, 0xfff60001u,
        0x0004fff6u, 0x00060008u, 0xfff60001u,
        0x0004fff6u, 0x00060008u, 0xfff60001u
    }, .col = {
        0xfff1003bu, 0xfffcffb8u, 0x001e0014u,
        0xffdefff1u, 0x003effdcu, 0xffd6002cu
    }, .rot = {9197, -13559, -13559, -9197}, .step = {1409, -16323} }
};

static inline int32_t upper(uint32_t v) { return (int16_t)((v + 0x8000u) >> 16); }
static inline int32_t q14(int32_t v) { return (v + 8192) >> 14; }
static inline int32_t code(int32_t x) { return (uint32_t)(x + 8) < 16u ? x + 8 : x < 0 ? 0 : 15; }

COLOR_HOT bool vc_color_row(const uint8_t *restrict active, const uint8_t *restrict burst,
                              const uint8_t *restrict phase, int32_t depth_q8, int mode,
                              uint8_t *restrict dst)
{
    if (depth_q8 < 2048 || depth_q8 > 20000 || mode < -1 || mode > 1) return false;
    const basis_t *tab = &tables[mode != 0];
    /* The same phase origin spans burst and active, so a small error in the
     * estimated sync position rotates both vectors together. */
    uint32_t acc = 0;
    int32_t sumD = 0, squareD = 0;
    int prev = phase[burst[0]];
    for (int i = 0; i < 26; ++i) {
        int next = phase[burst[3*i+3]];
        int32_t d = (int8_t)(next - prev - 20);
        sumD += d;
        squareD += d * d;
        acc += (uint32_t)d * tab->burst[i];
        prev = next;
    }
    int32_t b = -(int16_t)acc, r = -upper(acc);
    uint32_t mag2 = (uint32_t)(b*b) + (uint32_t)(r*r);
    /* Nominal burst peak is half the sync depth, 112 counts per unit
     * of phase increment. Reject untrustworthy gain and weak / absent bursts. */
    uint32_t expected = ((uint32_t)depth_q8 * 84u + 128) >> 8;
    uint32_t low = expected * 18 / 25, high = expected * 39 / 20;
    if (mag2 < low*low || mag2 > high*high) return false;
    /* Reject peaks without a sustained burst. Ratio of power in the
     * carrier to AC energy for this 26-tap basis, with PAL-specific gain. */
    uint32_t spread = (uint32_t)(26 * squareD - sumD * sumD);
    if (mag2 < (mode ? 27u : 20u) * spread) return false;
    /* Reference gain in Q20: 0.75 * 0.2 * 16 / 0.872025. Avoid a square root.
     * The integer divisions are once per row, never per pixel. */
    int32_t bx = (int32_t)((int64_t)b * 2885900 / mag2);
    int32_t by = (int32_t)((int64_t)r * 2885900 / mag2);
    const int16_t *rot = tab->rot + (mode < 0 ? 2 : 0);
    int32_t x = q14(bx * rot[0] - by * rot[1]);
    int32_t y = q14(bx * rot[1] + by * rot[0]);
    const int32_t cr = mode < 0 ? -182 : 182;
    const int32_t cs = tab->step[0], sn = tab->step[1];
    for (int k = 0; k < 40; ++k) {
        const uint8_t *q = active + k * 52 + (52 - 4 * TAPS) / 2;
        int p[TAPS+1];
        #pragma GCC unroll 16
        for (int j = 0; j <= TAPS; ++j) p[j] = phase[q[4*j]];
        uint32_t sum = 0;
        sum += (uint32_t)(int32_t)(int8_t)(p[1] - p[0] - 20) * tab->col[0];
        sum += (uint32_t)(int32_t)(int8_t)(p[2] - p[1] - 20) * tab->col[1];
        sum += (uint32_t)(int32_t)(int8_t)(p[3] - p[2] - 20) * tab->col[2];
        sum += (uint32_t)(int32_t)(int8_t)(p[4] - p[3] - 20) * tab->col[3];
        sum += (uint32_t)(int32_t)(int8_t)(p[5] - p[4] - 20) * tab->col[4];
        sum += (uint32_t)(int32_t)(int8_t)(p[6] - p[5] - 20) * tab->col[5];
        int32_t a = (int16_t)sum, d = upper(sum);
        int32_t u = (a*x + d*y + (1 << 19)) >> 20;
        int32_t v = ((((d*x - a*y) >> 8) * cr) + (1 << 19)) >> 20;
        dst[k] = (uint8_t)(code(u) * 16 + code(v));
        int32_t xx = q14(x*cs - y*sn);
        y = q14(x*sn + y*cs);
        x = xx;
    }
    return true;
}

/* vidrow: raw IQ line -> output row. See vidrow.h. */
#include "vidrow.h"
#include <stdlib.h>
#include <string.h>

/* The loops run for every row: in RAM they never wait for the flash cache. */
#ifdef ESP_PLATFORM
#define VR_HOT __attribute__((section(".iram1.vidrow"), noinline))
#else
#define VR_HOT
#endif
#define VR_INLINE static inline __attribute__((always_inline))

#define DEPTH_MIN_Q8 1024        /* sync to blank, below which no picture is scaled */
#define LEVEL_SLACK_Q8 155       /* 1 IRE at the usual 1.9 MHz from sync to blank */

#define P(k) ((int)phase[iq[k]])

VR_INLINE int turn(int d) { return (int8_t)d; }     /* the shortest way round the circle */

VR_INLINE uint8_t *put_pair(uint8_t *out, uint8_t a, uint8_t b, bool four_bit)
{
    if (four_bit) {
        *out++ = (uint8_t)(a << 4 | b);
    } else {
        *out++ = a;
        *out++ = b;
    }
    return out;
}

/* 13 samples a pixel: four steps cover twelve of them. */
VR_INLINE void row_160(const uint8_t *restrict iq, const uint8_t *restrict phase, const uint8_t *restrict gray,
                       uint8_t *restrict out, bool four_bit)
{
    for (const uint8_t *end = iq + VR_SAMPLES; iq != end; iq += 26) {
        int a = P(0), b = P(3), c = P(6), d = P(9), e = P(12);
        const int s = turn(b - a) + turn(c - b) + turn(d - c) + turn(e - d);
        a = P(13), b = P(16), c = P(19), d = P(22), e = P(25);
        const int u = turn(b - a) + turn(c - b) + turn(d - c) + turn(e - d);
        out = put_pair(out, gray[s], gray[u], four_bit);
    }
}

/* Sums of the steps up to each phase that is read. 26 samples give three pixels of twelve samples, from 0, 9 and 17. */
VR_INLINE void row_240(const uint8_t *restrict iq, const uint8_t *restrict phase, const uint8_t *restrict gray,
                       uint8_t *restrict out, bool four_bit)
{
    int at0 = P(0), at3 = P(3);
    for (const uint8_t *end = iq + VR_SAMPLES; iq != end;) {
        uint8_t v[6];
        for (int half = 0; half < 6; half += 3, iq += 26) {
            int a = P(6), b = P(9);
            int sum = turn(at3 - at0) + turn(a - at3) + turn(b - a);
            const int to9 = sum;
            a = P(12);
            sum += turn(a - b);
            v[half] = gray[sum];
            b = P(15), at0 = P(17);
            sum += turn(b - a) + turn(at0 - b);
            const int to17 = sum;
            a = P(18), b = P(21);
            sum += turn(a - at0) + turn(b - a);
            v[half + 1] = gray[sum - to9];
            a = P(24), at0 = P(26), at3 = P(29);
            sum += turn(a - b) + turn(at0 - a) + turn(at3 - at0);
            v[half + 2] = gray[sum - to17];
        }
        for (int k = 0; k < 6; k += 2) out = put_pair(out, v[k], v[k + 1], four_bit);
    }
}

/* 13 samples for two pixels of six samples. */
VR_INLINE void row_320(const uint8_t *restrict iq, const uint8_t *restrict phase, const uint8_t *restrict gray,
                       uint8_t *restrict out, bool four_bit)
{
    int a = P(0);
    for (const uint8_t *end = iq + VR_SAMPLES; iq != end; iq += 13) {
        int b = P(3), c = P(6);
        const int s = turn(b - a) + turn(c - b);
        a = P(7), b = P(10), c = P(13);
        const int u = turn(b - a) + turn(c - b);
        a = c;
        out = put_pair(out, gray[s], gray[u], four_bit);
    }
}

/* 50 ns steps that a pixel covers. */
static int pixel_steps(unsigned width) { return width == 320u ? 3 : 6; }

size_t vr_row_bytes(unsigned width, bool four_bit) { return four_bit ? width / 2u : width; }

void vr_tone_update(vr_tone_t *tone, unsigned width, bool four_bit, int32_t sync_q8, int32_t blank_q8)
{
    if (tone->width == width && tone->four_bit == four_bit && abs(sync_q8 - tone->sync_q8) <= LEVEL_SLACK_Q8 &&
        abs(blank_q8 - tone->blank_q8) <= LEVEL_SLACK_Q8) return;
    tone->width = width;
    tone->four_bit = four_bit;
    tone->sync_q8 = sync_q8;
    tone->blank_q8 = blank_q8;
    const int32_t depth = blank_q8 - sync_q8 < DEPTH_MIN_Q8 ? DEPTH_MIN_Q8 : blank_q8 - sync_q8;
    const int32_t steps = pixel_steps(width), top = four_bit ? 15 : 255;
    if (four_bit) {
        /* 16 runs of equal tones cost less than calculating all of them.
         * The tone of sum s, round((s*256 - blank*steps)*30 / den), passes k at
         * the first s >= (60*blank*steps + (2*k+1)*den) / (60*256).
         * The half-table offset is included before the ceiling division.
         * Negative limits saturate to 0. */
        const int32_t den = depth * steps * 5;
        const int32_t unit = 60 * 256;
        int32_t limit = 60 * blank_q8 * steps + den + (int32_t)(VR_TONES / 2) * unit + unit - 1;
        unsigned at = 0;
        for (int v = 0; v < 15; ++v, limit += 2 * den) {
            int32_t end = limit / unit;
            unsigned next = end <= 0 ? 0u : (unsigned)end > VR_TONES ? VR_TONES : (unsigned)end;
            if (next > at) memset(tone->value + at, v, next - at);
            at = next;
        }
        if (at < VR_TONES) memset(tone->value + at, 15, VR_TONES - at);
        return;
    }
    /* Sync to blank is 40 IRE; the top value is 100 IRE above blank. */
    const int32_t scale = (top << 16) / (depth * steps * 5 / 2), half = (int32_t)VR_TONES / 2;
    for (int32_t s = -half; s < half; ++s) {
        const int32_t v = ((s * 256 - blank_q8 * steps) * scale + (1 << 15)) >> 16;
        tone->value[s + half] = (uint8_t)(v < 0 ? 0 : v > top ? top : v);
    }
}

VR_HOT void vr_demod(const vr_tone_t *tone, const uint8_t *iq, const uint8_t *phase, uint8_t *out)
{
    const uint8_t *gray = tone->value + VR_TONES / 2u;
    if (tone->width == 160u) {
        if (tone->four_bit) row_160(iq, phase, gray, out, true);
        else row_160(iq, phase, gray, out, false);
    } else if (tone->width == 240u) {
        if (tone->four_bit) row_240(iq, phase, gray, out, true);
        else row_240(iq, phase, gray, out, false);
    } else {
        if (tone->four_bit) row_320(iq, phase, gray, out, true);
        else row_320(iq, phase, gray, out, false);
    }
}

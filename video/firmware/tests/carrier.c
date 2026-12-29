/* What a row of each width keeps of a tone in the video signal: nearly nothing of the color carrier, most of the detail. */
#include <math.h>
#include "check.h"
#include "vidrow.h"

#define SAMPLE_MHZ 40.0
#define SYNC_MHZ (-3.0)                 /* below the center, with 40 IRE = 1.9 MHz up to the blanking level */
#define BLANK_MHZ (-1.1)
#define GRAY_MHZ 1.0                    /* the middle of the picture tones */
#define SWING_MHZ .7                    /* a saturated color */

static uint8_t s_phase[256];

/* A level as the tracker measures it: 256ths of the phase step in 50 ns, where 256 steps are a turn. */
static int32_t level_q8(double mhz) { return (int32_t)lround(mhz / (SAMPLE_MHZ / 2.0) * 256.0 * 256.0); }

/* Part of the swing of a tone that is left in the pixels. */
static double kept(unsigned width, double tone_mhz)
{
    static uint8_t iq[VR_READ + 1u], out[VR_WIDTH_MAX];
    static vr_tone_t tone;
    double turns = 0;
    for (unsigned k = 0; k < sizeof(iq); ++k) {
        iq[k] = (uint8_t)lround(turns * 256.0);
        turns += (GRAY_MHZ + SWING_MHZ * sin(2.0 * M_PI * tone_mhz * k / SAMPLE_MHZ)) / SAMPLE_MHZ;
        turns -= floor(turns);
    }
    vr_tone_update(&tone, width, false, level_q8(SYNC_MHZ), level_q8(BLANK_MHZ));
    vr_demod(&tone, iq, s_phase, out);
    double sum = 0, squares = 0;
    for (unsigned x = 0; x < width; ++x) {
        sum += out[x];
        squares += (double)out[x] * out[x];
    }
    const double mean = sum / width, rms = sqrt(squares / width - mean * mean);
    const double full = 255.0 * SWING_MHZ / (2.5 * (BLANK_MHZ - SYNC_MHZ)) / sqrt(2.0);
    CHECK(fabs(mean - 255.0 * (GRAY_MHZ - BLANK_MHZ) / (2.5 * (BLANK_MHZ - SYNC_MHZ))) < 3.0);
    return rms / full;
}

int main(void)
{
    static const unsigned width[] = {160, 240, 320};
    for (unsigned k = 0; k < 256; ++k) s_phase[k] = (uint8_t)k;
    for (unsigned k = 0; k < 3; ++k) {
        const double carrier = kept(width[k], 3.579545), coarse = kept(width[k], .5), fine = kept(width[k], 1.5);
        printf("%u pixels: %2.0f %% of the color carrier, %2.0f %% at 0.5 MHz, %2.0f %% at 1.5 MHz\n", width[k], carrier * 100.0,
               coarse * 100.0, fine * 100.0);
        CHECK(carrier < (width[k] == 160 ? .1 : .06));
        CHECK(coarse > .9);
        CHECK(fine > (width[k] == 160 ? .6 : .7));
    }
    return check_result("color carrier in the brightness");
}

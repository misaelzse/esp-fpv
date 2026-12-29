/* A phase disturbance inside a wide pixel must cancel. A disturbance at the
 * shared end belongs to both windows that use it, including the last pixel. */
#include <math.h>
#include <string.h>
#include "check.h"
#include "vidrow.h"

static void check_windows(unsigned width, bool four)
{
    static const unsigned offsets[] = { 0, 9, 18 };
    static uint8_t phase[256], iq[VR_READ], out[VR_WIDTH_MAX + 1u];
    vr_tone_t tone = {0};
    const int32_t blank = -3277, sync = -9503;
    const unsigned span = width == 160u ? 12u : 11u;
    for (unsigned i = 0; i < 256; ++i) phase[i] = (uint8_t)i;
    vr_tone_update(&tone, width, four, sync, blank);
    for (int rate = -11; rate <= 26; rate += 3) {
        /* No interval crosses half a turn, even with the two largest errors. */
        for (unsigned i = 0; i < VR_READ; ++i)
            iq[i] = (uint8_t)(rate * (int)i + (int)((i * i + 19u * i + 7u) % 23u));
        memset(out, 0x55, sizeof(out));
        vr_demod(&tone, iq, phase, out);
        CHECK(out[vr_row_bytes(width, four)] == 0x55);
        for (unsigned x = 0; x < width; ++x) {
            const unsigned start = width == 240u ? 26u * (x / 3u) + offsets[x % 3u] :
                                   width == 320u ? 13u * (x / 2u) + 6u * (x % 2u) : 13u * x;
            CHECK(start + span < VR_READ);
            if (start + span >= VR_READ) return;
            int sum = 0;
            for (unsigned j = start; j < start + span; ++j) sum += (int8_t)(iq[j + 1u] - iq[j]);
            const int value = four ? out[x / 2u] >> (x % 2u ? 0 : 4) & 15 : out[x];
            /* Check the actual table lookup in both formats. The eight-bit table uses a fixed-point reciprocal. */
            int target = tone.value[(int)VR_TONES / 2 + sum];
            if (four) {
                const double fraction = (sum * 512.0 / span - blank) / (2.5 * (blank - sync));
                CHECK(target == (int)floor(15.0 * fmin(1, fmax(0, fraction)) + .5));
            }
            if (value != target) {
                printf("width %u four %d rate %d x %u got %d expected %d\n", width, four, rate, x, value, target);
                CHECK(false);
                return;
            }
        }
    }
}

int main(void)
{
    for (unsigned width = 160; width <= 320; width += 80) {
        check_windows(width, true);
        check_windows(width, false);
    }
    return check_result("gray of a pixel from the phase of its endpoints");
}

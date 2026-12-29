/* Lose the transmitter during a picture, then restore it. Use the time of the row in the IQ ring,
 * since a good row can still be in the USB queue when the carrier goes away. */
#include <string.h>
#include "check.h"
#include "made_video.h"
#include "vstream.h"

static uint8_t noise[1u << 16];
static uint32_t off_at, on_at, whole;
static vs_t stream;
static bool seen[VS_ROWS_MAX];
static unsigned before, bad, number, count, last;

static uint32_t dropout(void *ctx)
{
    const uint32_t from = made_until;
    const uint32_t w = made_exact_pos(ctx);
    const uint32_t end = made_until < on_at ? made_until : on_at;
    for (uint32_t p = from < off_at ? off_at : from; p < end; ++p)
        made_ring[p & (MADE_RING - 1)] = noise[p & (sizeof(noise) - 1)];
    return w;
}

static bool accept(void *ctx, const uint8_t *p, size_t bytes)
{
    (void)ctx;
    (void)bytes;
    if (p[2] & VS_FLAG_COLOR) return true;
    const uint32_t at = stream.trk.at;
    CHECK(((p[2] & VS_FLAG_PAL) != 0) == (made_std == &made_pal));
    if (at + (uint32_t)made_std->active + VR_READ <= off_at) {
        ++before;
        last = p[3];
    } else if (at < on_at) {
        ++bad;
    } else {
        if (p[3] != number) {
            if (number == 256) CHECK(p[3] != last);
            number = p[3];
            memset(seen, 0, sizeof(seen));
            count = 0;
        }
        const unsigned row = p[4] + 256u * p[5];
        if (!seen[row] && ++count == p[8] + 256u * p[9] && !whole) whole = at;
        seen[row] = true;
    }
    return true;
}

static void lose_signal(const made_standard_t *std, double db, unsigned size, unsigned us)
{
    vc_source_t src = made_start(std, db, MADE_GAIN, true);
    src.write_pos = dropout;
    vc_config_t cfg;
    vc_default_config(&cfg);
    vs_init(&stream, &src, &cfg, (vs_sink_t){ accept, NULL }, &vm_sizes[size], true, false);
    off_at = us * 40u;
    on_at = off_at + 100000u * 40u;
    before = bad = whole = 0;
    number = last = 256;
    while (!whole && made_now_us < (double)on_at / 40 + 500000) {
        int result = vs_step(&stream);
        made_pass(.5);
        if (result < 0 && result != VC_NO_ROW) made_pass(1000);
    }
    CHECK(before > 100);
    CHECK(!bad);
    CHECK(stream.trk.n.lost > 0);
    CHECK(whole && whole - on_at < 500000u * 40u);
}

int main(void)
{
    vc_init();
    srand(779);
    for (unsigned k = 0; k < sizeof(noise); ++k)
        noise[k] = (uint8_t)(made_quantize((float)(made_filtered_noise() * 3)) << 4);
    for (unsigned k = 0; k < sizeof(noise); ++k)
        noise[k] |= (uint8_t)made_quantize((float)(made_filtered_noise() * 3));
    lose_signal(&made_ntsc, 31, VM_FAST, 118860);
    lose_signal(&made_ntsc, 10, VM_NORMAL, 110235);
    lose_signal(&made_pal, 31, VM_SHARP, 92700);
    return check_result("signal lost during a picture");
}

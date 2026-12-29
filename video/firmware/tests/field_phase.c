/* Compare each packet with the transmitter's scan position, independently of the tracker's field count. */
#include "check.h"
#include "made_video.h"
#include "vstream.h"

static const made_standard_t progressive = { MADE_RATE * 1e6 / 15734.264, 524, 0, 3, 388, 19 };
static vs_t stream;
static unsigned wrong, lower, upper, early, checked, unknown, colors, carried_rows, after_loss;
static bool test_picture;
static unsigned locks, first_start;

static uint32_t interrupted(void *ctx)
{
    uint32_t from = made_until;
    const uint32_t w = made_exact_pos(ctx);
    const uint32_t off = 240000u * 40u, on = 300000u * 40u;
    const uint32_t end = made_until < on ? made_until : on;
    for (uint32_t k = from < off ? off : from; k < end; ++k) made_ring[k & (MADE_RING - 1u)] = 0;
    return w;
}

static bool receive(void *ctx, const uint8_t *p, size_t bytes)
{
    (void)ctx;
    (void)bytes;
    const vc_tracker_t *t = &stream.trk;
    const bool marked = (p[2] & VS_FLAG_LOWER) != 0;
    const uint32_t line = (uint32_t)llround(t->at / made_std->line);
    const double rel = fmod((double)line + made_std->before, made_std->lines / 2);
    const bool expected = !test_picture && made_std != &progressive && rel - floor(rel) > .25;
    if (locks != t->n.locks) {
        locks = t->n.locks;
        first_start = t->n.fields;
    }
    if (marked && t->n.fields == first_start) ++early;
    if (marked) {
        ++lower;
        if (t->at > 300000u * 40u) ++after_loss;
        if (p[2] & VS_FLAG_COLOR) ++colors;
    } else ++upper;
    if (t->carried && t->interlaced) ++carried_rows;
    if (marked || t->interlaced) {
        ++checked;
        if (marked != expected) {
            if (wrong < 3) printf("mismatch line=%u rel=%.1f lower=%u expected=%u fields=%u carried=%u\n",
                                 line, rel, marked, expected, t->n.fields, t->carried);
            ++wrong;
        }
    } else ++unknown;
    return true;
}

static void check_camera(const made_standard_t *std, bool test)
{
    vc_source_t src = made_start(std, 31, MADE_GAIN, true);
    src.write_pos = interrupted;
    vc_config_t cfg;
    vc_default_config(&cfg);
    vs_init(&stream, &src, &cfg, (vs_sink_t){ receive, NULL }, &vm_sizes[VM_SHARP], true, test);
    wrong = lower = upper = early = checked = unknown = colors = carried_rows = after_loss = locks = 0;
    test_picture = test;
    bool skipped = false;
    while (made_now_us < 500000) {
        int result = vs_step(&stream);
        if (!skipped && made_now_us > 96000) {
            made_pass(22000);
            skipped = true;
        }
        made_pass(result < 0 && result != VC_NO_ROW ? 1000 : .5);
    }
    printf("%s lower=%u upper=%u unknown=%u early=%u colors=%u carried=%u back=%u wrong=%u locks=%u\n",
           test ? "card" : std == &progressive ? "progressive" : std == &made_pal ? "PAL" : "NTSC",
           lower, upper, unknown, early, colors, carried_rows, after_loss, wrong, locks);
    CHECK(upper > 100);
    CHECK(!wrong && !early);
    if (test || std == &progressive) {
        CHECK(!lower && !checked);
    } else {
        CHECK(locks >= 2);
        CHECK(lower > 500 && checked > 4 * unknown);
        CHECK(carried_rows > 0 && after_loss > 0);
        if (std == &made_ntsc) CHECK(colors > 0);
    }
}

int main(void)
{
    vc_init();
    check_camera(&made_ntsc, false);
    check_camera(&made_pal, false);
    check_camera(&progressive, false);
    check_camera(&made_ntsc, true);
    return check_result("the half of each interlaced row");
}

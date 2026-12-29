/* vidcap: raw IQ ring -> lines and rows of the picture. See vidcap.h. */
#include "vidcap.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include "chroma.h"

/* The loops that run for every line stay in RAM: a miss in the flash cache costs more than a sample pair. */
#ifdef ESP_PLATFORM
#define VC_HOT __attribute__((section(".iram1.vidcap"), noinline))
#else
#define VC_HOT
#endif

#define STEP_LIMIT 112           /* clamp per step of 50 ns: |f| <= 8.75 MHz (FM clicks) */
#define STEP_BYTES 2u
#define EDGE_L 32                /* edge filter arm, steps (1.6 us; front porch is 1.5-1.65 us) */
#define TRACK_HALF 12            /* tracking window, steps each side (+-0.6 us) */
#define CARRIED_MAX 3u           /* field starts slept through before one is looked at */
#define ACQ_HALF 24
#define ACQ_TIP_OFF 88u          /* second half of a horizontal pulse, beyond the edge filter */
#define ACQ_DEPTH_Q8 (8 * 256)   /* same minimum step as the acquisition edge, 625 kHz */
#define SYNC_OFF 24              /* sync level window, samples after the edge */
#define SYNC_STEPS 32            /* inside an equalizing pulse too (2.35 us) */
#define BLANK_OFF 200            /* back porch window (burst averages out in FM) */
#define BLANK_STEPS 80
#define MID_OFF 600              /* 15..18 us: inside a broad pulse, picture otherwise */
#define MID_STEPS 64
#define MAX_MISSES 40
#define LINE_MAX 2600u
#define PERIOD_MIN (2500u << 8)
#define PERIOD_MAX (LINE_MAX << 8)
#define PERIOD_SPLIT (2551u << 8)
#define PERIOD_NTSC 650803u      /* 2542.2 samples */
#define PERIOD_PAL (2560u << 8)
#define ACQ_JITTER 24            /* samples that two lines may differ by when noise moves their edges */
#define ACQ_OFF (16u << 8)       /* samples from a standard's line to the mean of two, Q8 */
#define MAX_COAST 3000u          /* lines; beyond that relock instead */
#define MAX_CARRIED 120u         /* fields (2 s) counted on without seeing a start */
#define FIELD_GRACE 2u           /* lines a start may come late before it counts as missed */
#define EDGE_EVERY 8u            /* lines from one trusted edge to the next look */
#define NEAR_BEFORE 10u          /* broad pulses are looked for from so many lines before the start of a field ... */
#define NEAR_AFTER 4u            /* ... to so many behind it */
#define SEARCH_FIELDS 8u         /* starts missed in a row before every line is looked at again */
#define ACTIVE_NTSC 388u         /* sync edge to the first sample of a row */
#define ACTIVE_PAL 420u
#define BURST_OFF 220u           /* sync edge to the first sample of the color burst window */
#define ROW_LOOKUPS 300u         /* base cost of a row, in groups of 21 instructions */
#define COLOR_LOOKUPS 200u       /* cost of its color */
#define FREE_BLANK_Q8 -3277      /* -1 MHz */
#define FREE_SYNC_Q8 -9503       /* -2.9 MHz */

volatile uint32_t vc_lookups;

static uint8_t s_phase[256];     /* phase of an I/Q byte, 256 = 2 pi */
static int8_t s_step[256];       /* wrapped phase difference -> clamped step */

void vc_default_config(vc_config_t *cfg)
{
    cfg->height_pal = 288;
    cfg->height_ntsc = 240;
    cfg->skip_pal = 19;
    cfg->skip_ntsc = 13;
}

void vc_init(void)
{
    for (int b = 0; b < 256; ++b) {
        /* Nibbles are two's complement and floor-quantized: center +0.5. */
        float i = (float)(((b >> 4) ^ 8) - 8) + .5f, q = (float)(((b & 15) ^ 8) - 8) + .5f;
        s_phase[b] = (uint8_t)((int)lrintf(atan2f(q, i) * (128.f / 3.14159265f)) & 255);
        int v = (int8_t)(uint8_t)b;
        s_step[b] = (int8_t)(v > STEP_LIMIT ? STEP_LIMIT : v < -STEP_LIMIT ? -STEP_LIMIT : v);
    }
}

static inline uint8_t phase_at(const uint8_t *r, uint32_t m, uint32_t p) { return s_phase[r[p & m]]; }

static inline int32_t step_between(uint8_t from, uint8_t to) { return s_step[(uint8_t)(to - from)]; }

/* Sum of n steps from absolute position p. */
static VC_HOT int32_t psum(const vc_tracker_t *t, uint32_t p, int n)
{
    const uint8_t *r = t->src->ring;
    const uint32_t m = t->src->mask;
    uint8_t from = phase_at(r, m, p);
    int32_t s = 0;
    for (int k = 0; k < n; ++k) {
        uint8_t to = phase_at(r, m, p += STEP_BYTES);
        s += step_between(from, to);
        from = to;
    }
    vc_lookups += (uint32_t)n;
    return s;
}

static inline int32_t level_q8(const vc_tracker_t *t, uint32_t pos, int steps)
{
    return psum(t, pos, steps) * 256 / steps;
}

static int need(const vc_tracker_t *t, uint32_t end, uint32_t oldest)
{
    const vc_source_t *s = t->src;
    uint32_t w;
    while ((int32_t)((w = s->write_pos(s->ctx)) - end) < 0)
        if (!s->idle(s->ctx)) return VC_ERR_STALLED;
    return w - oldest > s->safe_bytes ? VC_ERR_OVERRUN : 0;
}

/* Falling sync edge near center: maximise level(before) - level(after), each
 * over EDGE_L steps. The level before is capped at clamp (blank), so that the
 * end of a bright line (picture -> front porch) cannot win.
 * Returns the edge, *strength in step sums. */
static VC_HOT uint32_t edge_find(const vc_tracker_t *t, uint32_t center, int half, int32_t clamp, int32_t *strength)
{
    enum { MAXN = 2 * ACQ_HALF + 2 * EDGE_L + 2 };
    int32_t cum[MAXN];
    int n = 2 * half + 2 * EDGE_L + 1;
    uint32_t base = (center & ~1u) - STEP_BYTES * (uint32_t)(half + EDGE_L);
    const uint8_t *r = t->src->ring;
    const uint32_t m = t->src->mask;
    uint8_t from = phase_at(r, m, base);
    cum[0] = 0;
    for (int k = 0; k < n; ++k) {
        uint8_t to = phase_at(r, m, base + STEP_BYTES * (uint32_t)(k + 1));
        cum[k + 1] = cum[k] + step_between(from, to);
        from = to;
    }
    vc_lookups += (uint32_t)n;
    const int32_t cap = clamp * EDGE_L;
    int32_t best = INT32_MIN;
    int bj = EDGE_L;
    for (int j = EDGE_L; j <= EDGE_L + 2 * half; ++j) {
        int32_t before = cum[j] - cum[j - EDGE_L];
        int32_t f = (before < cap ? before : cap) - (cum[j + EDGE_L] - cum[j]);
        if (f > best) { best = f; bj = j; }
    }
    *strength = best;
    return base + STEP_BYTES * (uint32_t)bj;
}

/* Find H sync from p: lowest 4.8 us window over two lines, confirmed by
 * edges one and two lines later. */
static bool acquire(vc_tracker_t *t, uint32_t p)
{
    enum { CELL = 8, CELLS = 2 * LINE_MAX / (2 * CELL), WIN = 12 };
    enum { EDGE_SPAN = 2u * (ACQ_HALF + EDGE_L) + 2u };
    int32_t cell[CELLS];
    p &= ~1u;
    if (need(t, p + CELLS * CELL * 2u, p) != 0) return false;
    for (int k = 0; k < CELLS; ++k) cell[k] = psum(t, p + (uint32_t)k * CELL * 2u, CELL);
    int32_t run = 0, best = INT32_MAX;
    int bk = 0;
    for (int k = 0; k < CELLS; ++k) {
        run += cell[k];
        if (k >= WIN) run -= cell[k - WIN];
        if (k >= WIN - 1 && run < best) { best = run; bk = k - WIN + 1; }
    }
    /* Blank estimate for the edge clamp: the 20th percentile cell. Sync
     * is ~7 % of a line, porches ~10 %, picture sits at or above blank. */
    uint16_t hist[2 * STEP_LIMIT + 1] = {0};
    for (int k = 0; k < CELLS; ++k) ++hist[cell[k] / CELL + STEP_LIMIT];
    int32_t clamp = -STEP_LIMIT;
    for (unsigned acc = 0; clamp < STEP_LIMIT && (acc += hist[clamp + STEP_LIMIT]) < CELLS / 5u; ++clamp) {}
    /* Sync sits ~24 below blank per step (-2.9 vs -1 MHz). */
    int32_t s1, s2, s3;
    uint32_t c1 = p + (uint32_t)bk * CELL * 2u;
    if (need(t, c1 + EDGE_SPAN, c1 - EDGE_SPAN) != 0) return false;
    uint32_t e1 = edge_find(t, c1, ACQ_HALF, clamp, &s1);
    if (s1 < EDGE_L * 8) return false;
    if (need(t, e1 + 2551u + EDGE_SPAN, e1 + 2551u - EDGE_SPAN) != 0) return false;
    uint32_t e2 = edge_find(t, e1 + 2551u, ACQ_HALF, clamp, &s2);
    int32_t d = (int32_t)(e2 - e1);
    if (s2 < EDGE_L * 8 || d < 2500 || d > (int32_t)LINE_MAX) return false;
    if (need(t, e2 + (uint32_t)d + EDGE_SPAN + BLANK_OFF + 2u * BLANK_STEPS, e2 + (uint32_t)d - EDGE_SPAN) != 0)
        return false;
    uint32_t e3 = edge_find(t, e2 + (uint32_t)d, ACQ_HALF / 2, clamp, &s3);
    int32_t d2 = (int32_t)(e3 - e2);
    /* Noise moves an edge by some samples: the mean names the standard, whose line is then nearer than the mean. */
    const uint32_t mean = (uint32_t)(d + d2) << 7, period = mean < PERIOD_SPLIT ? PERIOD_NTSC : PERIOD_PAL;
    if (s3 < EDGE_L * 8 || abs(d2 - d) > ACQ_JITTER || mean + ACQ_OFF < period || mean > period + ACQ_OFF) return false;
    /* Noise can line up three falling edges. Each must stay low past the edge filter and then
     * return to the porch. Otherwise a false vertical start can turn noise into picture rows. */
    const uint32_t edge[] = { e1, e2, e3 };
    int32_t sync = 0, blank = 0;
    for (int k = 0; k < 3; ++k) {
        sync = level_q8(t, edge[k] + SYNC_OFF, SYNC_STEPS);
        const int32_t tail = level_q8(t, edge[k] + ACQ_TIP_OFF, SYNC_STEPS);
        blank = level_q8(t, edge[k] + BLANK_OFF, BLANK_STEPS);
        const int32_t depth = blank - (sync > tail ? sync : tail);
        if (depth < ACQ_DEPTH_Q8 || 2 * abs(sync - tail) > depth) return false;
    }
    if (t->src->write_pos(t->src->ctx) - e1 > t->src->safe_bytes) return false;
    t->edge = t->at = e3;
    t->frac_q8 = 0;
    t->period_q8 = period;
    t->sync_q8 = sync;
    t->blank_q8 = blank;
    return true;
}

void vc_tracker_init(vc_tracker_t *t, const vc_source_t *src, const vc_config_t *cfg)
{
    memset(t, 0, sizeof(*t));
    t->cfg = *cfg;
    t->src = src;
    t->row_cost = 2u * LINE_MAX;   /* pessimistic until measured */
}

static int unlock(vc_tracker_t *t, int err)
{
    t->locked = false;
    t->interlaced = t->vertical_seen = t->lower = false;
    t->in_field = false;
    t->std = VC_STD_UNKNOWN;       /* do not finish a picture with rows from a new lock */
    if (err == VC_ERR_OVERRUN) ++t->n.overruns;
    if (err == VC_ERR_LOST) ++t->n.lost;
    return err;
}

/* The task was away for longer than the ring holds. Period and place in the
 * field stay valid, so the next call coasts to recent data. */
static int late(vc_tracker_t *t)
{
    ++t->n.overruns;
    return VC_NO_ROW;
}

static uint32_t frame_lines(const vc_tracker_t *t) { return t->std == VC_STD_PAL ? 625u : 525u; }

/* Counts lines, and carries the count over field starts that went by unseen. */
static void count_lines(vc_tracker_t *t, uint32_t lines)
{
    t->line_in_field += lines;
    while (t->in_field && t->line_in_field >= t->field_lines + FIELD_GRACE) {
        if (!t->free_run && ++t->carried > MAX_CARRIED) t->in_field = false;
        ++t->field;
        if (t->interlaced) t->lower = !t->lower;
        t->line_in_field -= t->field_lines;
        t->field_lines = frame_lines(t) - t->field_lines;
    }
}

/* A broad pulse ended either on this line or half a line earlier. In the latter case the
 * first picture line samples half a row lower. Demand both phases at the correct spacing:
 * a progressive camera may also send what looks like 262 or 312 lines per field. */
static void field_phase(vc_tracker_t *t)
{
    const uint32_t prev = t->at + MID_OFF - (t->period_q8 >> 9);
    const int32_t mid = level_q8(t, prev, MID_STEPS / 2);
    const int32_t depth = t->blank_q8 - t->sync_q8;
    const int32_t above = mid - t->sync_q8;
    if (t->src->write_pos(t->src->ctx) - prev > t->src->safe_bytes ||
        depth < ACQ_DEPTH_Q8 || (3 * above > depth && 3 * above < 2 * depth)) {
        t->interlaced = t->vertical_seen = false;
        return;
    }
    t->lower = 2 * above > depth;
    const uint32_t now = 2u * vc_lines_gone(t) - (unsigned)t->lower;
    const uint32_t elapsed = now - t->vertical, field = frame_lines(t);
    if (!t->in_field || !t->vertical_seen || !elapsed || elapsed % field) t->interlaced = false;
    else if ((elapsed / field) & 1u) t->interlaced = true;
    t->vertical = now;
    t->vertical_seen = true;
}

static void start_field(vc_tracker_t *t)
{
    t->broad_lines = (uint8_t)t->broad;
    if (!t->in_field || t->line_in_field >= NEAR_AFTER) ++t->field;   /* else it was carried a moment ago */
    t->std = t->period_q8 < PERIOD_SPLIT ? VC_STD_NTSC : VC_STD_PAL;
    field_phase(t);
    uint32_t half = frame_lines(t) / 2u, length = t->line_in_field + 1u;
    bool measured = t->in_field && (length == half || length == half + 1u);
    t->field_lines = measured ? frame_lines(t) - length : half;
    if (t->interlaced) t->field_lines = half + !t->lower;
    t->in_field = true;
    t->line_in_field = 0;
    t->carried = 0;
    ++t->n.fields;
}

void vc_free_run(vc_tracker_t *t) { t->free_run = true; }

static void start_free_run(vc_tracker_t *t, uint32_t p)
{
    t->edge = p & ~1u;
    t->frac_q8 = 0;
    t->period_q8 = PERIOD_NTSC;
    t->blank_q8 = FREE_BLANK_Q8;
    t->sync_q8 = FREE_SYNC_Q8;
    t->std = VC_STD_NTSC;
    t->field_lines = frame_lines(t) / 2u;
    t->line_in_field = 0;
}

unsigned vc_height(const vc_tracker_t *t)
{
    return t->std == VC_STD_PAL ? t->cfg.height_pal : t->std == VC_STD_NTSC ? t->cfg.height_ntsc : 0u;
}

static uint32_t first_line(const vc_tracker_t *t) { return t->std == VC_STD_PAL ? t->cfg.skip_pal : t->cfg.skip_ntsc; }

bool vc_in_blanking(const vc_tracker_t *t)
{
    return t->locked && t->in_field && t->line_in_field >= first_line(t) + vc_height(t);
}

bool vc_may_sleep(const vc_tracker_t *t, uint32_t *slept_field)
{
    if (!vc_in_blanking(t) || t->field == *slept_field || t->carried >= CARRIED_MAX) return false;
    *slept_field = t->field;
    return true;
}

/* Whether broad pulses may come in the next line. */
static bool field_may_start(const vc_tracker_t *t)
{
    const uint32_t line = t->line_in_field + 1u;
    return !t->in_field || t->carried >= SEARCH_FIELDS || line < NEAR_AFTER || line + NEAR_BEFORE > t->field_lines;
}

/* Moves to the line that begins rel (Q8) behind the last edge. */
static void advance(vc_tracker_t *t, int32_t rel)
{
    t->edge += (uint32_t)(rel >> 8);
    t->frac_q8 = rel & 255;
    t->at = t->edge & ~1u;
    ++t->n.lines;
}

static int picture_line(const vc_tracker_t *t)
{
    const uint32_t first = first_line(t);
    return t->in_field && t->line_in_field >= first && t->line_in_field < first + vc_height(t) ?
           (int)(t->line_in_field - first) : VC_NO_ROW;
}

VC_HOT int vc_next_line(vc_tracker_t *t)
{
    const vc_source_t *src = t->src;
    if (!t->locked) {
        uint32_t back = src->safe_bytes / 4u;
        if (back > 8192u) back = 8192u;
        if (t->free_run) start_free_run(t, src->write_pos(src->ctx) - back);
        else if (!acquire(t, src->write_pos(src->ctx) - back)) return VC_ERR_NO_HSYNC;
        t->locked = true;
        t->in_field = t->free_run;
        t->broad = t->misses = t->suspect_rows = 0;
        t->since_edge = 0;
        t->period_rest = 0;
        ++t->n.locks;
    }

    /* Caller was away (other tasks, USB): coast whole lines to recent data. Up to there the lines are followed, which
     * takes a tenth of their time, although the first ones may be too old for a row (vc_row_fits). */
    uint32_t lag = src->write_pos(src->ctx) - (t->edge + (t->period_q8 >> 8));
    if ((int32_t)lag > (int32_t)(src->safe_bytes - LINE_MAX)) {
        /* Preserve vertical sync after the blanking pause. No row work needs room here. */
        uint32_t keep = src->safe_bytes / 2u;
        if (vc_in_blanking(t) && keep > 3u * LINE_MAX) keep = src->safe_bytes - 3u * LINE_MAX;
        uint32_t lines = (lag - keep) / (t->period_q8 >> 8) + 1u;
        if (lines > MAX_COAST) return unlock(t, VC_ERR_OVERRUN);
        int32_t skip = t->frac_q8 + (int32_t)(lines * t->period_q8);   /* < 2^31 for MAX_COAST */
        t->edge += (uint32_t)(skip >> 8);
        t->frac_q8 = skip & 255;
        t->broad = 0;
        t->since_edge += lines;
        count_lines(t, lines);
        t->n.coasted += lines;
    }
    int32_t rel = t->frac_q8 + (int32_t)t->period_q8;     /* Q8, from the last edge */
    const bool searching = field_may_start(t);
    ++t->since_edge;
    if (!searching && t->since_edge < EDGE_EVERY) {
        advance(t, rel);
        t->broad = 0;
        count_lines(t, 1u);
        return picture_line(t);
    }

    uint32_t pred = (t->edge + (uint32_t)(rel >> 8)) & ~1u;
    uint32_t oldest = pred - 2u * (TRACK_HALF + EDGE_L) - 2u;
    int err = need(t, pred + 2u * (TRACK_HALF + EDGE_L) + 2u, oldest);
    if (err == VC_ERR_OVERRUN) return late(t);
    if (err) return unlock(t, err);

    int32_t strength;
    uint32_t e = edge_find(t, pred, TRACK_HALF, t->blank_q8 >> 8, &strength);
    int32_t depth = t->blank_q8 - t->sync_q8;
    /* Trust an edge at half the expected step (EDGE_L steps x depth). */
    const bool trusted = !t->free_run && depth > 512 && strength * 512 > EDGE_L * depth;
    ++t->n.looks;
    if (trusted) {
        /* The error of the period has added up over all lines since the last edge. */
        const int32_t err_q8 = (int32_t)(e - t->edge) * 256 - rel;
        const int32_t lines = !t->in_field ? 1 : t->since_edge < EDGE_EVERY ? (int32_t)EDGE_EVERY : (int32_t)t->since_edge;
        rel += err_q8 / 2;
        t->period_rest += err_q8;
        const int32_t correction = t->period_rest / (32 * lines);
        t->period_rest -= correction * 32 * lines;
        int32_t np = (int32_t)t->period_q8 + correction;
        t->period_q8 = np < (int32_t)PERIOD_MIN ? PERIOD_MIN : np > (int32_t)PERIOD_MAX ? PERIOD_MAX : (uint32_t)np;
        t->misses = 0;
        t->since_edge = 0;
    } else if (t->free_run) {
        t->since_edge = 0;
    } else {
        ++t->n.edge_misses;
        if (++t->misses > MAX_MISSES) return unlock(t, VC_ERR_LOST);
    }
    advance(t, rel);

    if (searching || trusted) {
        const uint32_t end = searching ? MID_OFF + 2u * MID_STEPS : BLANK_OFF + 2u * BLANK_STEPS;
        if ((err = need(t, t->at + end, oldest)) == VC_ERR_OVERRUN) {
            t->broad = 0;
            count_lines(t, 1u);
            return late(t);
        }
        if (err) return unlock(t, err);
    }
    if (searching) {
        /* Vertical: a broad pulse covers 15..18 us of the line. */
        int32_t mid_q8 = level_q8(t, t->at + MID_OFF, MID_STEPS);
        if (!t->free_run && mid_q8 < t->sync_q8 + depth / 2) {
            ++t->broad;
            count_lines(t, 1u);
            return VC_NO_ROW;
        }
    }
    /* Normal or equalizing line: track the levels (IIR 1/8). A line whose
     * edge was missed may be misplaced, and its levels too. */
    if (trusted) {
        int32_t s = level_q8(t, t->at + SYNC_OFF, SYNC_STEPS);
        int32_t b = level_q8(t, t->at + BLANK_OFF, BLANK_STEPS);
        t->sync_q8 += (s - t->sync_q8) / 8;
        t->blank_q8 += (b - t->blank_q8) / 8;
    }

    if (t->broad >= 2 && t->broad <= 4) start_field(t);
    else count_lines(t, 1u);
    t->broad = 0;
    return picture_line(t);
}

bool vc_row_fits(const vc_tracker_t *t, uint32_t at)
{
    const vc_source_t *s = t->src;
    /* The line may still be ahead of the DMA. */
    const int32_t behind = (int32_t)(s->write_pos(s->ctx) - at);
    return behind + (int32_t)(t->row_cost + LINE_MAX + s->step_bytes) <= (int32_t)s->safe_bytes;
}

/* The line from `start` in one piece. */
static const uint8_t *whole_line(vc_tracker_t *t, uint32_t start)
{
    const vc_source_t *src = t->src;
    const uint32_t at = start & src->mask, before = src->mask + 1u - at;
    if (before >= VR_READ) return src->ring + at;
    /* Words with words: a copy of single bytes costs more than the row. */
    _Static_assert(sizeof(t->line) >= VR_READ + 3u, "aligned copy of a raw line");
    const uint32_t shift = at & 3u;
    memcpy(t->line, src->ring + at - shift, before + shift);
    memcpy((uint8_t *)t->line + shift + before, src->ring, VR_READ - before);
    return (const uint8_t *)t->line + shift;
}

/* A row may start on the signal and end in noise. The next sync tip is a steady FM tone.
 * Subtract its expected rotation before wrapping. Noise wanders even when its mean fits. */
static VC_HOT bool pulse_present(const vc_tracker_t *t, uint32_t at)
{
    const uint8_t *r = t->src->ring;
    const uint32_t m = t->src->mask;
    const int32_t expected = (2 * t->sync_q8) >> 8;  /* 100 ns instead of 50 ns */
    int32_t drift = 0, scatter = 0;
    uint8_t from = phase_at(r, m, at + SYNC_OFF);
    for (int half = 0; half < 2; ++half) {
        for (int k = 0; k < SYNC_STEPS / 2; ++k) {
            at += 4u;
            uint8_t to = phase_at(r, m, at + SYNC_OFF);
            int32_t error = (int8_t)(uint8_t)(to - from - expected);
            drift += error;
            scatter += abs(error);
            from = to;
        }
        vc_lookups += SYNC_STEPS / 2;
        if (!half && scatter <= (SYNC_STEPS / 2) * 18 && abs(drift) <= (SYNC_STEPS / 2) * 10)
            return true;
    }
    if (scatter > SYNC_STEPS * 41 || abs(drift) > SYNC_STEPS * 12) return false;
    if (scatter <= SYNC_STEPS * 30) return true;
    /* A marginal tip must still stand out from the porch. */
    const uint32_t edge = at - 4u * SYNC_STEPS;
    const int32_t sync = level_q8(t, edge + SYNC_OFF, SYNC_STEPS);
    const int32_t tail = level_q8(t, edge + ACQ_TIP_OFF, SYNC_STEPS);
    const int32_t depth = t->blank_q8 - (sync > tail ? sync : tail);
    return depth >= ACQ_DEPTH_Q8 && 2 * abs(sync - tail) <= depth;
}

/* Whether the line at `at` ends with a sound pulse: 0, VC_NO_ROW or a VC_ERR_*. Waits for the pulse. */
static int closing_pulse(vc_tracker_t *t, uint32_t at)
{
    const vc_source_t *src = t->src;
    const uint32_t next = at + (t->period_q8 >> 8);
    const int err = need(t, next + SYNC_OFF + 4u * SYNC_STEPS + 1u, at);
    if (err == VC_ERR_OVERRUN) return late(t);
    if (err) return unlock(t, err);
    if (!pulse_present(t, next)) {
        if (src->write_pos(src->ctx) - at > src->safe_bytes) return late(t);
        return ++t->suspect_rows >= 2 ? unlock(t, VC_ERR_LOST) : VC_NO_ROW;
    }
    t->suspect_rows = 0;
    return 0;
}

int vc_demod_row(vc_tracker_t *t, uint32_t at, unsigned width, bool four_bit, uint8_t *dst)
{
    const vc_source_t *src = t->src;
    /* The wide pixels reach one sample farther each way. Keep the old centers and DMA deadline. */
    const uint32_t start = at + (t->std == VC_STD_PAL ? ACTIVE_PAL : ACTIVE_NTSC) - 1u;
    int err = need(t, start + VR_READ, at);
    if (err == VC_ERR_OVERRUN) return late(t);
    if (err) return unlock(t, err);
    const uint32_t w0 = src->write_pos(src->ctx);
    vr_tone_update(&t->tone, width, four_bit, t->sync_q8, t->blank_q8);
    vr_demod(&t->tone, whole_line(t, start) + (width == 160u ? 1u : 0u), s_phase, dst);
    /* Charge the host clock for the additional work of the wider windows. */
    vc_lookups += ROW_LOOKUPS + (width == 320u ? 25u : width == 240u ? 13u : 0u);
    if (!t->free_run && (err = closing_pulse(t, at)) != 0) return err;
    /* The data must still be there after reading it. */
    const uint32_t w1 = src->write_pos(src->ctx);
    if (w1 - at > src->safe_bytes) return late(t);
    /* Where write_pos moves in steps, their average is unbiased. */
    t->row_cost = (t->row_cost * 7u + (w1 - w0) + 4u) / 8u;
    ++t->n.rows;
    return 0;
}

const uint8_t *vc_phase_table(void) { return s_phase; }

int vc_copy_line(vc_tracker_t *t, uint32_t at, int from, unsigned samples, uint8_t *dst)
{
    const vc_source_t *src = t->src;
    const uint32_t start = at + (uint32_t)from, oldest = from < 0 ? start : at;
    int err = need(t, start + samples, oldest);
    if (err == VC_ERR_OVERRUN) return late(t);
    if (err) return unlock(t, err);
    if ((err = closing_pulse(t, at)) != 0) return err;
    const uint32_t first = start & src->mask, before = src->mask + 1u - first;
    memcpy(dst, src->ring + first, before < samples ? before : samples);
    if (before < samples) memcpy(dst + before, src->ring, samples - before);
    vc_lookups += samples / 64u;                 /* the host clock: about 12 us */
    if (src->write_pos(src->ctx) - oldest > src->safe_bytes) return late(t);
    ++t->n.rows;
    return 0;
}

bool vc_color_line(vc_tracker_t *t, uint32_t at, uint8_t *dst)
{
    const vc_source_t *src = t->src;
    const uint32_t burst = (at + BURST_OFF) & src->mask;
    if (t->std != VC_STD_NTSC || burst + VC_BURST_BYTES > src->mask + 1u) return false;
    const bool found = vc_color_row(whole_line(t, at + ACTIVE_NTSC), src->ring + burst, s_phase,
                                    t->blank_q8 - t->sync_q8, 0, dst);
    vc_lookups += COLOR_LOOKUPS;
    return found && src->write_pos(src->ctx) - at <= src->safe_bytes;
}

#if !defined(ESP_PLATFORM) || defined(LCD_LOCAL_STORAGE)
/* Center sample of each 3-pixel group. Same 11-sample carrier notch and
 * unwrap distances as the middle pixel of row_240(). */
static inline unsigned center240(const uint8_t *iq, const uint8_t *gray)
{
    const int a = s_phase[iq[9]], b = s_phase[iq[11]], c = s_phase[iq[13]];
    const int d = s_phase[iq[15]], e = s_phase[iq[18]], f = s_phase[iq[20]];
    return gray[(int8_t)(b-a) + (int8_t)(c-b) + (int8_t)(d-c) + (int8_t)(e-d) + (int8_t)(f-e)];
}

VC_HOT bool vc_thin_strokes(vc_tracker_t *t, uint32_t at, const uint8_t *upper, const uint8_t *lower, uint8_t *value)
{
    if (!t->locked || t->free_run || t->std != VC_STD_NTSC || t->tone.width != 240 || t->tone.four_bit ||
        t->at - at < 2400u || t->at - at > 2700u || !vc_row_fits(t, at)) return false;
    if (!pulse_present(t, at + (t->period_q8 >> 8))) return false;
    const uint8_t *iq = whole_line(t, at + ACTIVE_NTSC - 1u);
    const uint8_t *gray = t->tone.value + VR_TONES/2;
    /* Every qualifying pair contains one odd probe. In a flat or dark
     * picture this avoids examining the other 40 groups altogether.
     * A full white impulse on a dark row must not become a new stripe. */
    unsigned high = 0, steps = 0, run = 0;
    memset(value, 0, 80);
    for (unsigned i = 1; i < 80; i += 2) {
        unsigned x = i*3+1;
        if (upper[x] < 96 && lower[x] < 96) {
            value[i] = center240(iq + i*26, gray);
            ++steps;
        }
        if (value[i] >= 180) {
            if (++high > 20 || ++run > 6) { high = 0; break; }
        } else run = 0;
    }
    /* Host timing model, including the saved row and application below. */
    vc_lookups += 68 + steps*2;
    if (!high) return false;
    steps = 0;
    for (unsigned i = 0; i < 80; i += 2) {
        if (value[i+1] < 180 && (!i || value[i-1] < 180)) continue;
        unsigned x = i*3+1;
        if (upper[x] < 96 && lower[x] < 96) {
            value[i] = center240(iq + i*26, gray);
            ++steps;
        }
    }
    vc_lookups += 82 + steps*2 + high*4;
    return t->src->write_pos(t->src->ctx) - at <= t->src->safe_bytes;
}
#endif

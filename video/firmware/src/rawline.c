/* rawline: the signal of whole lines -> packets. See rawline.h. */
#include "rawline.h"
#include <string.h>

#define CODED_WAIT_LINES 32u     /* 2 ms: longest wait of a packet */
#define SAMPLES_WAIT_LINES 160u  /* 10 ms: a packet fills most of the port's buffer */
#define BEHIND_SAMPLES 12000u    /* 5 lines: from here on a pair is not followed by another */
#define YIELD_LINES 16u          /* behind a full port only late rows come: its buffer holds more than this */
#define REST_LINES 64u           /* 4 ms: time for a full port to empty before rows come more often */

static void put_u16(uint8_t *p, unsigned v)
{
    p[0] = (uint8_t)v;
    p[1] = (uint8_t)(v >> 8);
}

static bool coded(const rl_t *s) { return s->kind != RL_EVERY_SAMPLE; }

/* Never 0, which says that a row has not come yet. */
static uint16_t field_mark(const rl_t *s) { return (uint16_t)(s->trk.field | 0x8000u); }

static void forget_rows(rl_t *s)
{
    memset(s->seen, 0, sizeof(s->seen));
    s->round_rows = 0;
    s->interlaced = s->trk.interlaced;
}

void rl_init(rl_t *s, const vc_source_t *src, const vc_config_t *cfg, vs_sink_t sink, rl_kind_t kind)
{
    memset(s, 0, sizeof(*s));
    vc_tracker_init(&s->trk, src, cfg);
    s->sink = sink;
    s->kind = kind;
    s->full_line = s->packet_line = 0u - REST_LINES;
    s->slept_field = UINT32_MAX;
}

static void send(rl_t *s)
{
    if (!s->packet_bytes) return;
    const uint32_t now = vc_lines_gone(&s->trk);
    if (s->sink.write(s->sink.ctx, s->packet, s->packet_bytes)) {
        ++s->n.packets;
        s->n.bytes += (uint32_t)s->packet_bytes;
        s->packet_bytes = 0;
        s->seen[s->packet_half][s->packet_row] = field_mark(s);
        if (coded(s) || ++s->round_rows < vc_height(&s->trk) * (s->interlaced ? 2u : 1u)) return;
        ++s->n.rounds;
        forget_rows(s);
        return;
    }
    s->full_line = now;
    if (now - s->packet_line < (coded(s) ? CODED_WAIT_LINES : SAMPLES_WAIT_LINES)) return;
    ++s->n.stale;
    s->packet_bytes = 0;
}

static bool wanted(const rl_t *s, unsigned row, unsigned half)
{
    const uint16_t seen = s->seen[half][row];
    if (!coded(s) || !seen) return !seen;
    /* A half comes back in every second field. Pairs of rows take turns. One that missed its turn does not wait
     * for the next and goes first when the port is full. A port with time to spare takes all. */
    const unsigned halves = s->interlaced ? 2u : 1u;
    const unsigned visits = ((field_mark(s) - seen) & 0x7FFFu) / halves;
    const bool turn = (s->trk.field / halves + row / 2u) % 2u == 0u;
    const uint32_t since_full = vc_lines_gone(&s->trk) - s->full_line;
    return visits > 2u || (visits == 2u && turn && since_full >= YIELD_LINES) ||
           (visits == 1u && since_full >= REST_LINES);
}

static void make_packet(rl_t *s, unsigned row, unsigned half)
{
    vc_tracker_t *const t = &s->trk;
    uint8_t *const p = s->packet;
    const int from = coded(s) ? RL_CODED_FROM : -RL_LEAD;
    size_t payload = coded(s) ? PC_SAMPLES : RL_SAMPLES;
    if (vc_copy_line(t, t->at, from, (unsigned)payload, p + RL_HEADER) != 0) return;
    const uint32_t began = t->src->write_pos(t->src->ctx);
    if (coded(s)) payload = pc_encode(p + RL_HEADER, vc_phase_table(), s->kind == RL_CODED_FINE, p + RL_HEADER);
    p[0] = VS_MAGIC0;
    p[1] = RL_MAGIC1;
    p[2] = (uint8_t)((coded(s) ? RL_FLAG_CODED : 0u) | (s->kind == RL_CODED_FINE ? RL_FLAG_FINE : 0u) |
                     (t->std == VC_STD_PAL ? VS_FLAG_PAL : 0u) |
                     (half ? VS_FLAG_LOWER : 0u));
    p[3] = (uint8_t)t->field;
    put_u16(p + 4, row);
    put_u16(p + 6, (unsigned)payload);
    put_u16(p + 8, (unsigned)from);
    put_u16(p + 10, (t->edge - t->at) * 256u + (unsigned)t->frac_q8);
    put_u16(p + 12, (unsigned)t->sync_q8);
    put_u16(p + 14, (unsigned)t->blank_q8);
    put_u16(p + RL_HEADER + payload, vs_crc16(p + 2, RL_HEADER - 2u + payload));
    s->packet_bytes = RL_HEADER + payload + VS_CRC;
    s->work = (s->work * 15u + (t->src->write_pos(t->src->ctx) - began) + 8u) / 16u;
    s->packet_row = row;
    s->packet_half = half;
    s->packet_line = vc_lines_gone(t);
}

int rl_step(rl_t *s)
{
    const int line = vc_next_line(&s->trk);
    if (s->interlaced != s->trk.interlaced) forget_rows(s);
    send(s);
    if (line < 0 || line >= (int)VS_ROWS_MAX || s->packet_bytes) return line;
    const unsigned half = s->trk.interlaced && s->trk.lower;
    if (!wanted(s, (unsigned)line, half)) return line;
    /* A coded line takes about as long as it lasts, so a late reader would stay late and lose lines in a row.
     * A pair that has begun is completed. */
    const uint32_t behind = s->trk.src->write_pos(s->trk.src->ctx) - s->trk.at;
    const bool follows = coded(s) && !(line & 1) && vc_lines_gone(&s->trk) - s->packet_line <= 1u;
    if (((int32_t)behind > (int32_t)BEHIND_SAMPLES && follows) || !vc_row_fits(&s->trk, s->trk.at)) {
        ++s->n.skipped;
        return line;
    }
    make_packet(s, (unsigned)line, half);
    send(s);
    return line;
}

bool rl_time_to_sleep(rl_t *s) { return vc_may_sleep(&s->trk, &s->slept_field); }

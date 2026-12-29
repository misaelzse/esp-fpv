/* vstream: picture lines -> packets -> a sink that never blocks. See vstream.h. */
#include "vstream.h"
#include <string.h>
#include "testcard.h"

#define CARRIED_MAX 3u           /* field starts slept through before one is looked at */
#define WAIT_LINES 32u           /* 2 ms: longest wait of a packet */
#define COLOR_EVERY 8u           /* rows from one with color to the next, in each of the two fields of a picture */
#define REST_LINES 64u           /* 4 ms: time for a full port to empty before rows are repeated */

uint16_t vs_crc16(const uint8_t *p, size_t n)
{
    static uint32_t table[256];   /* the sum in the upper half: one load a byte */
    if (!table[1]) {
        for (uint32_t b = 0; b < 256u; ++b) {
            uint32_t c = b << 24;
            for (int k = 0; k < 8; ++k) c = c & 0x80000000u ? (c << 1) ^ 0x10210000u : c << 1;
            table[b] = c;
        }
    }
    uint32_t crc = 0xFFFF0000u;
    for (const uint8_t *end = p + n; p != end; ++p) crc = (crc << 8) ^ table[(crc >> 24) ^ *p];
    return (uint16_t)(crc >> 16);
}

static void put_u16(uint8_t *p, unsigned v)
{
    p[0] = (uint8_t)v;
    p[1] = (uint8_t)(v >> 8);
}

static void start_round(vs_t *s)
{
    memset(s->sent, 0, sizeof(s->sent));
    s->sent_rows = 0;
    s->round_fields = 0;
}

static void start_picture(vs_t *s)
{
    s->fields = 0;
    ++s->number;
    ++s->n.pictures;
}

void vs_init(vs_t *s, const vc_source_t *src, const vc_config_t *cfg, vs_sink_t sink,
             const vm_size_t *size, bool four_bit, bool test)
{
    memset(s, 0, sizeof(*s));
    vc_tracker_init(&s->trk, src, cfg);
    if (test) vc_free_run(&s->trk);
    s->sink = sink;
    s->size = size;
    s->four_bit = four_bit;
    s->full_line = 0u - REST_LINES;
    s->slept_field = UINT32_MAX;
}

void vs_set_format(vs_t *s, const vm_size_t *size, bool four_bit)
{
    s->size = size;
    s->four_bit = four_bit;
    s->packet_bytes = 0;
    start_round(s);
    start_picture(s);
}

static uint8_t field_mark(const vs_t *s) { return (uint8_t)(0x80u | (s->field & 0x7Fu)); }

static void notice_field(vs_t *s)
{
    if (s->trk.std != s->std) {              /* PAL <-> NTSC: other rows */
        s->std = s->trk.std;
        s->packet_bytes = 0;
        start_round(s);
        start_picture(s);
    }
    if (s->trk.field == s->field) return;
    s->field = s->trk.field;
    ++s->round_fields;
    if (++s->fields >= s->size->fields) start_picture(s);
}

static void note_sent(vs_t *s, unsigned row)
{
    const bool first = !s->sent[row];
    s->sent[row] = field_mark(s);
    if (!first || ++s->sent_rows < vm_height(s->size, s->std == VC_STD_PAL)) return;
    start_round(s);
    start_picture(s);
}

/* Hands the waiting packet over, or gives it up when it has become old. */
static void send(vs_t *s)
{
    if (!s->packet_bytes) return;
    const uint32_t now = vc_lines_gone(&s->trk);
    if (s->sink.write(s->sink.ctx, s->packet, s->packet_bytes)) {
        ++s->n.packets;
        s->n.bytes += (uint32_t)s->packet_bytes;
        s->packet_bytes = 0;
        /* Color never waits: the next row matters more. */
        if (s->has_color && s->sink.write(s->sink.ctx, s->color, VS_COLOR_PACKET)) {
            ++s->n.color;
            s->n.bytes += VS_COLOR_PACKET;
        }
        note_sent(s, s->packet_row);
        return;
    }
    s->full_line = now;
    if (now - s->packet_line < WAIT_LINES) return;
    ++s->n.stale;
    s->packet_bytes = 0;
}

static bool wanted(const vs_t *s, unsigned row)
{
    const unsigned spread = s->size->spread;
    const unsigned since_turn = (s->field + spread * VS_ROWS_MAX - row) % spread;   /* fields */
    if (!s->sent[row]) return !since_turn || s->round_fields > since_turn;          /* missed in its field */
    return !since_turn && s->sent[row] != field_mark(s) && vc_lines_gone(&s->trk) - s->full_line >= REST_LINES;
}

/* The color of the line of the waiting packet, under a copy of its header. */
static bool make_color(vs_t *s)
{
    uint8_t *const p = s->color;
    if (!vc_color_line(&s->trk, s->trk.at, p + VS_HEADER)) return false;
    memcpy(p, s->packet, VS_HEADER);
    p[2] |= VS_FLAG_COLOR;
    put_u16(p + VS_HEADER + VC_CHROMA_CELLS, vs_crc16(p + 2, VS_HEADER - 2u + VC_CHROMA_CELLS));
    return true;
}

static void make_packet(vs_t *s, unsigned row)
{
    uint8_t *const p = s->packet, *const pixels = p + VS_HEADER;
    const unsigned width = s->size->width, height = vm_height(s->size, s->std == VC_STD_PAL);
    if (vc_demod_row(&s->trk, s->trk.at, width, s->four_bit, pixels) != 0) return;
    if (s->trk.free_run) testcard_row(pixels, width, s->four_bit, row, height, s->field, s->number);
    p[0] = VS_MAGIC0;
    p[1] = VS_MAGIC1;
    p[2] = (uint8_t)((s->four_bit ? VS_FLAG_4BIT : 0u) | (s->std == VC_STD_PAL ? VS_FLAG_PAL : 0u));
    p[3] = s->number;
    put_u16(p + 4, row);
    put_u16(p + 6, width);
    put_u16(p + 8, height);
    const size_t payload = vr_row_bytes(width, s->four_bit);
    put_u16(pixels + payload, vs_crc16(p + 2, VS_HEADER - 2u + payload));
    s->packet_bytes = VS_HEADER + payload + VS_CRC;
    s->packet_row = row;
    s->packet_line = vc_lines_gone(&s->trk);
    /* Rows 0, 5, 8, 13: every fourth of a field, so that both fields need the same time in the port. */
    s->has_color = (row + (row & 1u) * 3u) % COLOR_EVERY == 0 && width == 4u * VC_CHROMA_CELLS && s->four_bit && !s->trk.free_run &&
                   make_color(s);
}

bool vs_time_to_sleep(vs_t *s)
{
    if (!vc_in_blanking(&s->trk) || s->trk.field == s->slept_field || s->trk.carried >= CARRIED_MAX) return false;
    s->slept_field = s->trk.field;
    return true;
}

int vs_step(vs_t *s)
{
    const int line = vc_next_line(&s->trk);
    notice_field(s);
    send(s);
    const int row = line >= 0 ? vm_row(s->size, (unsigned)line) : -1;
    if (row < 0 || !wanted(s, (unsigned)row)) return line;
    if (s->packet_bytes) {
        ++s->n.full;
        return line;
    }
    if (vc_row_fits(&s->trk, s->trk.at)) {
        make_packet(s, (unsigned)row);
        send(s);
    }
    return line;
}

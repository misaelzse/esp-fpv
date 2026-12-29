/* vstream: picture lines -> packets -> a sink that never blocks.
 *
 * One loop does everything on the single C5 core: vs_step() follows one video
 * line and turns it into a packet when the picture needs that row. A packet
 * goes to the sink whole or not at all. One that finds no room waits alone,
 * for 2 ms at most; meanwhile lines go by without being demodulated. So a slow
 * port costs rows, and never makes them old.
 *
 * Which rows: every row once a round, however slow the port is, so none
 * starves. A size that is too large for one field spreads its rows over
 * several, every second or third row a field, so that the port works evenly.
 * A row that was missed in its field follows in the next one; one that was sent
 * goes again in its next field while the port has room. A picture number lasts
 * until every row was sent or, at most, for the fields given by the size: a
 * viewer keeps the older pixels of a missing row.
 *
 * Packet (little endian), one per row:
 *   0  u8  0xC5, u8 0x56            magic
 *   2  u8  flags: bit0 4-bit pixels (two per byte, high nibble first),
 *              bit1 PAL (else NTSC), bit2 color, bit3 lower half of a
 *              confirmed interlaced picture (row number and height stay the same)
 *   3  u8  picture number
 *   4  u16 row   6 u16 width   8 u16 height
 *   10 payload: width bytes (8-bit) or width/2 bytes (4-bit)
 *   .. u16 CRC-16/CCITT-FALSE over bytes 2 .. end of payload
 * Every fourth row of a field with 4-bit pixels is followed by its color, if
 * the line has a burst: the same header with bit2 of the flags set, then
 * VC_CHROMA_CELLS bytes, Cb in the high and Cr in the low nibble.
 * Console text may appear between packets; receivers resynchronize on the
 * magic and drop packets whose CRC fails. */
#pragma once
#include <stddef.h>
#include "chroma.h"
#include "vidcap.h"
#include "vidmode.h"

#ifdef __cplusplus
extern "C" {
#endif

#define VS_MAGIC0 0xC5u
#define VS_MAGIC1 0x56u
#define VS_HEADER 10u
#define VS_CRC 2u
#define VS_PACKET_MAX (VS_HEADER + VR_WIDTH_MAX + VS_CRC)
#define VS_ROWS_MAX 288u
#define VS_FLAG_4BIT 1u
#define VS_FLAG_PAL 2u
#define VS_FLAG_COLOR 4u
#define VS_FLAG_LOWER 8u
#define VS_COLOR_PACKET (VS_HEADER + VC_CHROMA_CELLS + VS_CRC)

typedef struct {
    /* Takes the whole packet and returns true, or takes nothing. */
    bool (*write)(void *ctx, const uint8_t *packet, size_t bytes);
    void *ctx;
} vs_sink_t;

typedef struct {
    uint32_t pictures, packets, bytes;
    uint32_t full;                /* rows left out because the port had no room */
    uint32_t stale;               /* packets given up after waiting too long */
    uint32_t color;               /* color packets */
} vs_counters_t;

typedef struct {
    vc_tracker_t trk;
    vs_sink_t sink;
    const vm_size_t *size;
    bool four_bit;
    vc_std_t std;                 /* standard of the round */
    uint8_t number;               /* of the picture */
    uint32_t field;               /* the tracker's, to notice the next one */
    unsigned fields;              /* since the picture number changed */
    uint32_t slept_field;         /* the last one whose blanking was slept through */
    uint8_t sent[VS_ROWS_MAX];    /* per row: 0 = not in this round, else a mark of the field */
    unsigned sent_rows;
    unsigned round_fields;        /* since the round began */
    uint8_t packet[VS_PACKET_MAX];
    size_t packet_bytes;          /* 0: no packet waits */
    uint8_t color[VS_COLOR_PACKET];
    bool has_color;               /* the waiting packet has a color packet behind it */
    unsigned packet_row;
    uint32_t packet_line;         /* when it was made; line clock */
    uint32_t full_line;           /* when the port last had no room; line clock */
    vs_counters_t n;
} vs_t;

/* test: a made-up picture on the line clock instead of the received one. */
void vs_init(vs_t *s, const vc_source_t *src, const vc_config_t *cfg, vs_sink_t sink,
             const vm_size_t *size, bool four_bit, bool test);

/* Changes the format between two rows. The tracker keeps its lock. */
void vs_set_format(vs_t *s, const vm_size_t *size, bool four_bit);

/* Follows one line, may send its row. Returns the vc_next_line() result
 * (picture line, VC_NO_ROW or VC_ERR_*); on an error the caller should yield
 * briefly (no signal, transport stopped). */
int vs_step(vs_t *s);

/* Whether the caller may sleep for a tick now without losing a row: once a
 * field, behind its last line. Every fourth field stays awake and finds the
 * start of the next one. */
bool vs_time_to_sleep(vs_t *s);

uint16_t vs_crc16(const uint8_t *p, size_t n);

#ifdef __cplusplus
}
#endif

/* rawline: the signal of whole lines -> packets, for a decoder on the computer.
 *
 * The board only finds the lines. Levels, sharpness, noise and color are the computer's work. Two kinds:
 *   coded    the phase of the line from the burst on (phase_code.h), about 140 bytes with 16 steps a turn, 180 with 32.
 *            Rows come in pairs, so that the decoder can tell color from fine strokes by two neighbors, and every pair
 *            in every second picture. For live pictures.
 *   samples  every sample with the sync pulse in front and the next one behind, 2.7 kB. Each line of both halves comes
 *            once before any comes again, in more than a second. For measurements.
 *
 * Packet (little endian):
 *   0  u8  0xC5, u8 0x57            magic: viewers of rows (vstream.h) skip it
 *   2  u8  flags: bit0 coded, bit1 PAL (else NTSC), bit2 32 steps a turn (else 16),
 *              bit3 lower half of a confirmed interlaced picture
 *   3  u8  number of the field
 *   4  u16 row
 *   6  u16 bytes of the payload
 *   8  i16 first sample of the payload, from the origin of the line
 *   10 i16 sync edge, from the origin of the line, sample / 256
 *   12 i16 level of the sync pulse, 14 i16 level of blanking: turns / 65536 in 50 ns
 *   16 payload. samples: one byte each, 40 million a second, I in the high nibble, Q in the low one, both signed
 *   .. u16 CRC-16/CCITT-FALSE over bytes 2 .. end of the payload */
#pragma once
#include "phase_code.h"
#include "vstream.h"

#define RL_MAGIC1 0x57u
#define RL_HEADER 16u
#define RL_FLAG_CODED 1u
#define RL_FLAG_FINE 4u
#define RL_SAMPLES 2720u         /* the longest line and 96 samples or more behind it */
#define RL_LEAD 64               /* of them in front of the sync edge: room for the filters of the decoder */
#define RL_CODED_FROM 196        /* first sample of the coded part: behind the sync pulse, in front of the burst */
#define RL_PACKET (RL_HEADER + RL_SAMPLES + VS_CRC)

typedef enum { RL_CODED, RL_CODED_FINE, RL_EVERY_SAMPLE } rl_kind_t;

typedef struct {
    uint32_t packets, bytes;     /* sent */
    uint32_t stale;              /* given up after waiting too long */
    uint32_t rounds;             /* samples: times that every line was sent */
    uint32_t skipped;            /* wanted, but the reader was too far behind */
} rl_counters_t;

typedef struct {
    vc_tracker_t trk;
    vs_sink_t sink;
    rl_kind_t kind;
    bool interlaced;             /* what the notes below are for: both halves */
    uint16_t seen[2][VS_ROWS_MAX];   /* field in which the row was sent last; 0: not yet */
    unsigned round_rows;         /* samples: rows sent in this round */
    uint8_t packet[RL_PACKET];
    size_t packet_bytes;         /* 0: no packet waits */
    unsigned packet_row, packet_half;
    uint32_t packet_line;        /* when it was made; line clock */
    uint32_t full_line;          /* when the port last had no room; line clock */
    uint32_t slept_field;
    uint32_t work;               /* samples that arrive while a packet is made: mean */
    rl_counters_t n;
} rl_t;

void rl_init(rl_t *s, const vc_source_t *src, const vc_config_t *cfg, vs_sink_t sink, rl_kind_t kind);

/* Follows one line, may send it. Returns the vc_next_line() result, like vs_step(). */
int rl_step(rl_t *s);

/* See vs_time_to_sleep(). */
bool rl_time_to_sleep(rl_t *s);

/* vidcap: video rows from the raw IQ ring of the receiver, with the CPU.
 *
 * The analog output (PARLIO RX -> ring -> BitScrambler -> DAC) goes on beside
 * it; this only reads the 40 MS/s raw ring behind the DMA.
 * Raw byte = I (signed 4 bit, high nibble) | Q (signed 4 bit, low nibble).
 *
 * Sync tracking uses the phase step between every second sample (50 ns,
 * unambiguous to +-10 MHz), summed without gaps, so that only the noise of the
 * two end points stays. A steady lock looks at the sync edge of every eighth
 * line and for broad pulses only around the expected start of a field; the
 * lines between follow from the period. Rows are demodulated by vidrow.
 *
 * Use: vc_tracker_init(), then call vc_next_line() once per video line; it
 * returns the picture line it is (or VC_NO_ROW), and vc_demod_row() may then
 * demodulate it. The tracker locks, finds the field start, and coasts over
 * gaps when the caller was away (other tasks, USB).
 *
 * Portable C: no ESP-IDF headers; the same file builds in the host test. */
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include "vidrow.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    const uint8_t *ring;          /* raw IQ ring, power-of-two size */
    uint32_t mask;                /* ring size - 1 */
    uint32_t safe_bytes;          /* max lag behind write_pos before data may be overwritten */
    uint32_t step_bytes;          /* write_pos moves in steps of up to so many bytes; 0: it is exact */
    /* Absolute count of completed bytes (wraps at 2^32). Byte at absolute
     * position p lives at ring[p & mask]. Called in a spin loop. */
    uint32_t (*write_pos)(void *ctx);
    /* Called while spinning for data; return false to give up (stalled
     * transport, menu open, ...). */
    bool (*idle)(void *ctx);
    void *ctx;
} vc_source_t;

typedef enum { VC_STD_UNKNOWN = 0, VC_STD_PAL = 1, VC_STD_NTSC = 2 } vc_std_t;

typedef struct {
    uint16_t height_pal;          /* picture lines per field */
    uint16_t height_ntsc;
    uint8_t  skip_pal;            /* lines after the last broad-pulse line before picture line 0 */
    uint8_t  skip_ntsc;
} vc_config_t;

typedef struct {
    uint32_t lines;               /* lines followed, looked at or calculated */
    uint32_t looks;               /* lines whose sync edge was searched */
    uint32_t edge_misses;         /* looks without a trusted edge */
    uint32_t coasted;             /* lines skipped because the caller fell behind */
    uint32_t fields;              /* field starts found */
    uint32_t locks;               /* successful acquisitions */
    uint32_t lost;                /* lock losses */
    uint32_t overruns;            /* DMA lapped the reader */
    uint32_t rows;                /* rows demodulated */
} vc_counters_t;

enum {
    VC_NO_ROW = -100,             /* line tracked; not a picture line */
    VC_ERR_NO_HSYNC = -1,         /* no periodic sync found (no signal?) */
    VC_ERR_OVERRUN = -3,          /* the DMA lapped the reader; relocking */
    VC_ERR_LOST = -4,             /* too many missed edges; relocking */
    VC_ERR_STALLED = -5,          /* source idle() gave up */
};

typedef struct {
    vc_config_t cfg;
    const vc_source_t *src;
    bool free_run;                /* no signal: the line clock runs by itself */
    bool locked;
    uint32_t edge;                /* last sync edge, absolute */
    int32_t frac_q8;              /* fraction of a sample beyond edge */
    uint32_t period_q8;           /* line period, samples * 256 */
    int32_t period_rest;          /* edge errors too small for a step of period_q8 */
    uint32_t at;                  /* edge rounded to a pair: this line's origin */
    int32_t sync_q8, blank_q8;    /* demod levels, phase per 50 ns step * 256 */
    vc_std_t std;                 /* from the line period; valid once a field was found */
    bool in_field;                /* line_in_field is meaningful */
    unsigned broad, misses;
    uint32_t since_edge;          /* lines since the last trusted edge */
    uint32_t field;               /* counts the field starts, seen or carried */
    uint32_t line_in_field;       /* lines since the last broad-pulse line */
    uint32_t vertical;            /* last observed end of broad sync, in half lines */
    uint32_t field_lines;         /* expected length of this field: the two of a frame differ by one line */
    unsigned carried;             /* field starts counted on since one was last seen */
    uint32_t row_cost;            /* DMA bytes that arrive while one row is demodulated */
    uint8_t broad_lines;          /* PAL: 3 = first field, 2 = second */
    uint8_t suspect_rows;         /* consecutive rows without a sound closing pulse */
    bool vertical_seen;
    bool interlaced;              /* opposite vertical phases seen at the right spacing */
    bool lower;                   /* the picture lines fall half a row lower */
    vr_tone_t tone;
    uint32_t line[VR_SAMPLES / 4u + 2u];   /* a line that crosses the end of the ring, in one piece */
    vc_counters_t n;
} vc_tracker_t;

void vc_default_config(vc_config_t *cfg);

/* Builds the phase tables (static, 512 bytes). Call once before use. */
void vc_init(void);

void vc_tracker_init(vc_tracker_t *t, const vc_source_t *src, const vc_config_t *cfg);

/* Track the next line. Returns its picture line (0 .. vc_height()-1),
 * VC_NO_ROW, or a VC_ERR_* (the tracker then relocks on the next call).
 * A calculated line may still be ahead of the DMA. */
int vc_next_line(vc_tracker_t *t);

/* NTSC lines by the clock alone, with about the work of a real signal: for a
 * test picture. Call after vc_tracker_init(). */
void vc_free_run(vc_tracker_t *t);

/* Picture lines per field for the current standard (0 before the first field). */
unsigned vc_height(const vc_tracker_t *t);

/* Behind the last picture line and before the first one of the next field. */
bool vc_in_blanking(const vc_tracker_t *t);

/* Whether the caller may sleep for a tick now without losing a row: once a field, behind its last line. Every fourth
 * field stays awake and finds the start of the next one. slept_field: a note of the caller, UINT32_MAX at first. */
bool vc_may_sleep(const vc_tracker_t *t, uint32_t *slept_field);

/* Lines gone by since vc_tracker_init(): a clock of 64 us. */
static inline uint32_t vc_lines_gone(const vc_tracker_t *t) { return t->n.lines + t->n.coasted; }

/* Whether the line at `at` (t->at after vc_next_line() returned its row)
 * can be demodulated now without the DMA lapping the reader (depends on how
 * far behind the caller is and on the measured CPU cost). */
bool vc_row_fits(const vc_tracker_t *t, uint32_t at);

/* Demodulate the line at `at` into dst: vr_row_bytes(width, four_bit) bytes,
 * 0 = blanking level, top value = 100 IRE. Waits until the line is complete.
 * Returns 0, VC_NO_ROW on a suspect signal or DMA overrun, or a VC_ERR_*. */
int vc_demod_row(vc_tracker_t *t, uint32_t at, unsigned width, bool four_bit, uint8_t *dst);

/* Copies the raw samples at + from .. at + from + samples - 1 of the line at `at`. Waits until they are there and the
 * line has its closing pulse. Returns like vc_demod_row(). */
int vc_copy_line(vc_tracker_t *t, uint32_t at, int from, unsigned samples, uint8_t *dst);

/* Phase of an I/Q byte, 256 = one turn; valid after the first vc_tracker_init(). */
const uint8_t *vc_phase_table(void);

/* The color of the same line: VC_CHROMA_CELLS bytes, see chroma.h. Call it
 * right after vc_demod_row(). False without a reliable burst, for PAL, whose
 * line parity is not tracked, or when the DMA was faster. */
bool vc_color_line(vc_tracker_t *t, uint32_t at, uint8_t *dst);

#if !defined(ESP_PLATFORM) || defined(LCD_LOCAL_STORAGE)
/* Optional NTSC 4:3 white stroke probes after a successful 240-pixel row.
 * at must be the previous line of this field, omitted by the scaler.
 * upper and lower are its two decoded 240-byte neighbors. A true result
 * returns 80 sparse center values; only use adjacent values >= 180.
 * Never waits for an old row or changes sync tracking. */
bool vc_thin_strokes(vc_tracker_t *t, uint32_t at, const uint8_t *upper, const uint8_t *lower, uint8_t *value);
#endif

/* CPU cost since boot in pair lookups, about 21 instructions each: the host
 * test clocks the DMA by it. */
extern volatile uint32_t vc_lookups;

#ifdef __cplusplus
}
#endif

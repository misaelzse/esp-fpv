/* vidrow: one line of raw IQ bytes -> one output row, 4 or 8 bits a pixel.
 *
 * Phase steps over three samples (75 ns, unambiguous to +-6.7 MHz) that share
 * their end points. A run of joined steps telescopes: a pixel costs one phase
 * lookup for three samples, and only its two outer phases add noise. A table
 * turns the sum of a pixel into its gray value; it holds the levels of the
 * signal, so it is built again when they move.
 *
 * The NTSC color carrier (3.58 MHz) would draw a mesh over every colored area.
 * A pixel of the size with 160 is the mean over 300 ns, about one period of the
 * carrier. The wider sizes use three weighted steps of 75 ns, whose sum has its
 * zero there.
 *
 * Portable C: no ESP-IDF headers; the same file builds in the host tests. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define VR_SAMPLES 2080u         /* active samples behind a row, 160 x 13 */
#define VR_READ (VR_SAMPLES + 4u) /* the last pixel reaches beyond them */
#define VR_WIDTH_MAX 320u
#define VR_TONES 2304u           /* sums of up to nine steps of +-128 */

typedef struct {
    uint8_t value[VR_TONES];
    unsigned width;               /* 0: not built yet */
    bool four_bit;
    int32_t sync_q8, blank_q8;
} vr_tone_t;

/* Bytes of a row on the wire. width: 160, 240 or 320. */
size_t vr_row_bytes(unsigned width, bool four_bit);

/* Builds the table when the format changed or a level moved by over 1 IRE.
 * Levels: phase per 50 ns step * 256, as the tracker keeps them. */
void vr_tone_update(vr_tone_t *tone, unsigned width, bool four_bit, int32_t sync_q8, int32_t blank_q8);

/* iq: VR_READ bytes in one piece. phase: 256 entries, 256 = 2 pi. */
void vr_demod(const vr_tone_t *tone, const uint8_t *iq, const uint8_t *phase, uint8_t *out);

#ifdef __cplusplus
}
#endif

/* chroma: the color of one line of raw IQ bytes, measured against its burst.
 *
 * One cell covers 52 samples, four pixels of a row 160 wide. It holds the two
 * color differences Cb = (B' - Y') / 1.772 and Cr = (R' - Y') / 1.402 of the
 * line as 8 + 16 x difference, limited to 0 .. 15, so 8 is no color.
 *
 * Portable C, integers only: no ESP-IDF headers; the same file builds in the
 * host tests. */
#pragma once
#include <stdbool.h>
#include <stdint.h>

#define VC_CHROMA_CELLS 40u
#define VC_BURST_BYTES 81u

/* burst: contiguous 81 bytes at H edge + 220 samples (5.5 us).
 * active: 2080 contiguous bytes, starting at edge + 388 NTSC, +420 PAL.
 * phase: 256-entry I4/Q4 to phase table from the tracker (256 per turn).
 * depth_q8: blank_q8 - sync_q8, in 50 ns step units times 256.
 * mode: 0 NTSC, +1/-1 PAL V switch of this line on the air; any other value is
 * refused. The parity of a PAL line does not follow from its row number.
 * dst: VC_CHROMA_CELLS bytes, Cb in the high and Cr in the low nibble.
 * False, and dst as it was, when the burst is missing, too weak or too strong.
 * The caller owns the ring and rejects what the DMA overwrote meanwhile. */
bool vc_color_row(const uint8_t *active, const uint8_t *burst, const uint8_t *phase,
                  int32_t depth_q8, int mode, uint8_t *dst);

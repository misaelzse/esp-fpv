/* testcard: a made-up picture for the USB video. See testcard.h. */
#include "testcard.h"
#include <string.h>
#include "vidrow.h"

#define PLACES 40u               /* columns: 4, 6 or 8 pixels each */
#define SQUARE (PLACES / 8u)

void testcard_row(uint8_t *out, unsigned width, bool four_bit, unsigned row, unsigned height,
                  uint32_t field, uint8_t number)
{
    const size_t bytes = vr_row_bytes(width, four_bit) / PLACES;
    const bool squares = row >= height - height / 4u;
    for (unsigned place = 0; place < PLACES; ++place, out += bytes) {
        const unsigned square = place / SQUARE;
        const bool white = squares ? number >> (7u - square) & 1u : place == field % PLACES;
        const unsigned grey = white ? 15u : squares ? 0u : square * 2u;
        memset(out, (int)(grey * 17u), bytes);
    }
}

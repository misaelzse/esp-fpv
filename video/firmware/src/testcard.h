/* testcard: a made-up picture for the USB video, to judge the port and the CPU without a transmitter.
 *
 * Eight gray steps, a white bar that moves one of 40 places a field, and in
 * the lowest quarter the picture number in squares, highest bit first. */
#pragma once
#include <stdbool.h>
#include <stdint.h>

/* One packed row. width: 160, 240 or 320. */
void testcard_row(uint8_t *out, unsigned width, bool four_bit, unsigned row, unsigned height,
                  uint32_t field, uint8_t number);

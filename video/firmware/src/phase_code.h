/* phase_code: the phase of a received line in two to three bits a value.
 *
 * Video is frequency modulated, so the phase of the signal holds the whole line: brightness, color, sync and burst.
 * One value stands for PC_STRIDE samples (125 ns at 40 million a second) and is the mean phase of two of them in
 * sixteenths or thirty-seconds of a turn. A rounding error stays with its value and does not add up along the line.
 * Coder and decoder follow the phase with the same loop, and only the error of its forecast is sent, in a code with
 * short words for small errors. Portable C: no ESP-IDF headers. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define PC_STRIDE 5u
#define PC_PAIR 2u               /* samples between the two of a value */
#define PC_VALUES 464u           /* from the burst to the end of the picture, NTSC and PAL */
#define PC_SAMPLES (PC_VALUES * PC_STRIDE)
#define PC_BYTES_MAX (PC_VALUES + 4u)    /* the longest word has 8 bits */

/* The loop counts in steps / 256. What an error of one step moves: the phase, and its change from value to value. */
#define PC_16_PHASE 160
#define PC_16_SPEED 128
#define PC_32_PHASE 192
#define PC_32_SPEED 96

/* Length of the word for an error, by its lowest 4 or 5 bits. Shorter words come first in the code, equal ones in
 * the order of the table. */
#define PC_16_WORD_BITS { 1, 3, 5, 7, 8, 8, 8, 8, 8, 8, 8, 8, 7, 6, 5, 2 }
#define PC_32_WORD_BITS { 2, 2, 5, 6, 7, 7, 7, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 7, 7, 7, 7, 6, 4, 2 }

/* samples: PC_SAMPLES I/Q bytes. phase: of an I/Q byte, 256 = one turn. dst may be the place of the samples.
 * fine: 32 steps a turn, else 16. The first word is the phase itself in 5 or 4 bits.
 * Returns the bytes written; the last one is filled up with zeros. */
size_t pc_encode(const uint8_t *samples, const uint8_t phase[256], bool fine, uint8_t *dst);

/* The mean phases in steps. Returns false when the words end early or go on behind the last value. */
bool pc_decode(const uint8_t *src, size_t bytes, bool fine, uint8_t values[PC_VALUES]);

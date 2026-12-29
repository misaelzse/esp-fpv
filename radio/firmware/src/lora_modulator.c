#include "lora_modulator.h"

/* Time is counted in 64ths of a chip. A chip lasts 4000000 / 812500 samples, so a sample is exactly 13. */
#define SAMPLE_UNITS   13
#define CHIP_UNITS     64
#define SYMBOL_UNITS   (64 * CHIP_UNITS)
/* Phase turns by this, out of 2^32 per sample, for each unit of frequency: 812500 / 4096 Hz. */
#define PHASE_PER_UNIT (13 * 16384)

#define PREAMBLE      14
#define SYNC_FIRST    8  /* the sync word 0x12 as chip shifts */
#define SYNC_SECOND   16
#define FALLING       (PREAMBLE + 2) /* symbol where the falling chirps begin. The last of three is a quarter long */
#define FIXED         2              /* symbols with a shift of 1 between them and the data */
#define SYMBOLS       (FALLING + 3 + FIXED + LORA_TX_SYMBOLS)
#define SYMBOL_BITS   6

/* Codeword of each nibble: the nibble, lowest bit first, and four parity bits. */
static const uint8_t codewords[16] = {0x00, 0xd1, 0x72, 0xa3, 0xb4, 0x65, 0xc6, 0x17,
                                      0xe8, 0x39, 0x9a, 0x4b, 0x5c, 0x8d, 0x2e, 0xff};
static const uint8_t whitening[LORA_BYTES] = {0xff, 0xfe, 0xfc, 0xf8, 0xf0, 0xe1, 0xc2, 0x85};

_Static_assert(LORA_TX_SAMPLES * SAMPLE_UNITS == LORA_END_QUARTERS * SYMBOL_UNITS / 4, "packet length");
_Static_assert(LORA_TX_US * (LORA_TX_RATE / 1000000) == LORA_TX_SAMPLES, "packet duration");

/* Coding, interleaving and Gray mapping. */
void lora_payload_symbols(const uint8_t data[LORA_BYTES], uint8_t shifts[LORA_TX_SYMBOLS]) {
    uint8_t bits[LORA_TX_SYMBOLS * SYMBOL_BITS] = {0};
    for (unsigned nibble = 0; nibble < 2 * LORA_BYTES; nibble++) {
        const unsigned byte = data[nibble / 2] ^ whitening[nibble / 2];
        const unsigned word = codewords[byte >> (nibble & 1 ? 4 : 0) & 15];
        for (unsigned bit = 0; bit < 8; bit++) bits[nibble + 2 * LORA_BYTES * bit] = word >> bit & 1;
    }
    for (unsigned i = 0; i < LORA_TX_SYMBOLS; i++) {
        unsigned gray = 0;
        for (unsigned bit = 0; bit < SYMBOL_BITS; bit++) gray |= (unsigned)bits[SYMBOL_BITS * i + bit] << bit;
        unsigned value = gray;
        while (gray >>= 1) value ^= gray;
        shifts[i] = (uint8_t)((value + 1) % 64);
    }
}

/* Symbols are numbered without the falling chirps. */
static unsigned chip_shift(unsigned symbol, const uint8_t shifts[LORA_TX_SYMBOLS]) {
    if (symbol < PREAMBLE) return 0;
    if (symbol == PREAMBLE) return SYNC_FIRST;
    if (symbol == PREAMBLE + 1) return SYNC_SECOND;
    symbol -= FALLING;
    return symbol < FIXED ? 1 : shifts[symbol - FIXED];
}

/* Ramps end between samples. Rounding the length of each symbol on its own would accumulate drift. */
void lora_plan(const uint8_t data[LORA_BYTES], lora_plan_t *plan) {
    uint8_t shifts[LORA_TX_SYMBOLS];
    lora_payload_symbols(data, shifts);
    plan->count = 0;
    unsigned at = 0;
    for (unsigned i = 0; i < SYMBOLS; i++) {
        const bool down = i >= FALLING && i < FALLING + 3;
        const unsigned length = i == FALLING + 2 ? SYMBOL_UNITS / 4 : SYMBOL_UNITS;
        const unsigned shift = down ? 0 : chip_shift(i < FALLING ? i : i - 3, shifts);
        const unsigned stop = at + length;
        const int slope = down ? -PHASE_PER_UNIT : PHASE_PER_UNIT;
        for (unsigned t = at; t < stop;) {
            const unsigned q = (t - at + shift * CHIP_UNITS) % SYMBOL_UNITS;
            const unsigned wrap = t + SYMBOL_UNITS - q;
            const unsigned end = wrap < stop ? wrap : stop;
            const unsigned first = (t + SAMPLE_UNITS - 1) / SAMPLE_UNITS;
            const unsigned last = (end + SAMPLE_UNITS - 1) / SAMPLE_UNITS;
            if (first < last) {
                const int f = (int)(q + first * SAMPLE_UNITS - t) - SYMBOL_UNITS / 2;
                plan->ramps[plan->count++] =
                    (lora_ramp_t){(uint32_t)(f * slope), (uint32_t)(SAMPLE_UNITS * slope), last};
            }
            t = end;
        }
        at = stop;
    }
}

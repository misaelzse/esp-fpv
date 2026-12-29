/* phase_code: the phase of a received line in two to three bits a value. See phase_code.h. */
#include "phase_code.h"
#if defined(ESP_PLATFORM)
#define PC_HOT __attribute__((section(".iram1.phase_code"), noinline))
#else
#define PC_HOT
#endif
#define INLINE static inline __attribute__((always_inline))

typedef struct { uint8_t word, bits; } word_t;

/* By the lowest bits of the error. */
static const word_t *words(bool fine)
{
    static const uint8_t bits16[16] = PC_16_WORD_BITS, bits32[32] = PC_32_WORD_BITS;
    static word_t table16[16], table32[32];
    word_t *const table = fine ? table32 : table16;
    const uint8_t *const bits = fine ? bits32 : bits16;
    const unsigned steps = fine ? 32u : 16u;
    if (table[0].bits) return table;
    unsigned word = 0;
    for (unsigned length = 1; length <= 8u; ++length, word <<= 1)
        for (unsigned k = 0; k < steps; ++k)
            if (bits[k] == length) table[k].word = (uint8_t)word++;
    for (unsigned k = steps; k-- > 0;) table[k].bits = bits[k];   /* table[0] last: it says that the rest is there */
    return table;
}

/* In steps; the bits above the lowest ones do not count. */
INLINE uint32_t mean_phase(const uint8_t *samples, const uint8_t phase[256], unsigned bits)
{
    const uint32_t first = phase[samples[0]];
    const int32_t apart = (int32_t)((phase[samples[PC_PAIR]] - first) << 24) >> 24;
    return (first + (uint32_t)((apart + 1) >> 1) + (128u >> bits)) >> (8u - bits);
}

INLINE int32_t signed_error(uint32_t error, unsigned bits) { return (int32_t)(error << (32u - bits)) >> (32u - bits); }

INLINE size_t encode(const uint8_t *samples, const uint8_t phase[256], uint8_t *dst, const word_t *table,
                     unsigned bits, int32_t to_phase, int32_t to_speed)
{
    const uint32_t lowest = (1u << bits) - 1u;
    uint8_t *to = dst;
    unsigned count = bits;
    uint32_t held = mean_phase(samples, phase, bits) & lowest, at = held << 8, speed = 0;
    for (const uint8_t *const end = samples + PC_SAMPLES; (samples += PC_STRIDE) != end;) {
        at += speed;
        const uint32_t error = mean_phase(samples, phase, bits) - ((at + 128u) >> 8);
        const int32_t off = signed_error(error, bits);
        at += (uint32_t)(off * to_phase);
        speed += (uint32_t)(off * to_speed);
        const word_t *const w = &table[error & lowest];
        held = held << w->bits | w->word;
        count += w->bits;
        if (count >= 8u) {                       /* never more bytes out than values in: dst may be the samples */
            count -= 8u;
            *to++ = (uint8_t)(held >> count);
        }
    }
    if (count) *to++ = (uint8_t)(held << (8u - count));
    return (size_t)(to - dst);
}

PC_HOT static size_t encode16(const uint8_t *samples, const uint8_t *phase, uint8_t *dst, const word_t *table)
{
    return encode(samples, phase, dst, table, 4u, PC_16_PHASE, PC_16_SPEED);
}

PC_HOT static size_t encode32(const uint8_t *samples, const uint8_t *phase, uint8_t *dst, const word_t *table)
{
    return encode(samples, phase, dst, table, 5u, PC_32_PHASE, PC_32_SPEED);
}

size_t pc_encode(const uint8_t *samples, const uint8_t phase[256], bool fine, uint8_t *dst)
{
    return (fine ? encode32 : encode16)(samples, phase, dst, words(fine));
}

bool pc_decode(const uint8_t *src, size_t bytes, bool fine, uint8_t values[PC_VALUES])
{
    const word_t *const table = words(fine);
    const unsigned value_bits = fine ? 5u : 4u, steps = 1u << value_bits;
    if (!bytes) return false;
    size_t next = value_bits;
    values[0] = src[0] >> (8u - value_bits);
    uint32_t at = (uint32_t)values[0] << 8, speed = 0;
    for (unsigned k = 1; k < PC_VALUES; ++k) {
        unsigned word = 0, bits = 0, error = steps;
        while (error == steps) {
            if (next >= bytes * 8u || bits == 8u) return false;
            word = word << 1 | (src[next / 8u] >> (7u - next % 8u) & 1u);
            ++next;
            ++bits;
            for (error = 0; error < steps && (table[error].bits != bits || table[error].word != word);) ++error;
        }
        at += speed;
        values[k] = (uint8_t)((error + ((at + 128u) >> 8)) & (steps - 1u));
        at += (uint32_t)(signed_error(error, value_bits) * (fine ? PC_32_PHASE : PC_16_PHASE));
        speed += (uint32_t)(signed_error(error, value_bits) * (fine ? PC_32_SPEED : PC_16_SPEED));
    }
    return (next + 7u) / 8u == bytes;
}

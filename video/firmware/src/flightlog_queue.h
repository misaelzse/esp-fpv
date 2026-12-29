/* flightlog_queue: records of the flight log that wait for the flash.
 *
 * A record is a type, a length and as many bytes. Callers exclude each other.
 * Portable C: no ESP-IDF headers; the same file builds in the host test. */
#pragma once
#include <stdbool.h>
#include <stdint.h>

typedef struct {
    uint8_t *bytes;
    uint32_t size;                       /* a power of two */
    uint32_t head, tail;                 /* bytes put in and taken out so far */
} flog_queue_t;

static inline uint32_t flog_queue_filled(const flog_queue_t *q) { return q->head - q->tail; }

static inline void flog_queue_clear(flog_queue_t *q) { q->tail = q->head; }

/* False when the record does not fit. */
static inline bool flog_queue_put(flog_queue_t *q, uint8_t type, const void *payload, uint8_t length)
{
    if (q->size - flog_queue_filled(q) < 2u + length) return false;
    const uint8_t *from = payload;
    q->bytes[q->head++ & (q->size - 1u)] = type;
    q->bytes[q->head++ & (q->size - 1u)] = length;
    for (unsigned k = 0; k < length; ++k) q->bytes[q->head++ & (q->size - 1u)] = from[k];
    return true;
}

/* The oldest records that fit into `room` bytes, one behind the other. Returns their bytes. */
static inline uint32_t flog_queue_take(flog_queue_t *q, uint8_t *to, uint32_t room)
{
    uint32_t taken = 0;
    while (q->tail != q->head) {
        const uint32_t record = 2u + q->bytes[(q->tail + 1u) & (q->size - 1u)];
        if (taken + record > room) break;
        for (const uint32_t end = taken + record; taken < end; ++taken) to[taken] = q->bytes[q->tail++ & (q->size - 1u)];
    }
    return taken;
}

/* usb_ring: bytes on their way to a USB endpoint that takes packets of 64 bytes.
 *
 * The computer collects full packets and hands them to its program when its buffer is full or a shorter packet
 * comes. Every such end costs the program a wake-up, so full packets are the rule, and usb_ring_end() asks for an
 * end behind what is in the ring at that moment.
 *
 * One reader (the interrupt); writers exclude each other and the reader. What the interrupt calls is always inlined:
 * a copy in flash would stop the program while the flash is written.
 * Portable C: no ESP-IDF headers; the same file builds in the host test. */
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#define USB_RING_PACKET 64u
#define USB_RING_NOTHING (-1)
#define USB_RING_INLINE static inline __attribute__((always_inline))

typedef struct {
    uint8_t *bytes;
    uint32_t size;                       /* a power of two */
    uint32_t head, tail;                 /* bytes put in and taken out so far */
    uint32_t end;                        /* a transfer ends here ... */
    bool end_due;                        /* ... and has not yet */
    uint32_t last_end;                   /* the latest end asked for, taken up when that one has come. If it replaced
                                            that one, a ring that is always full would never reach an end */
} usb_ring_t;

static inline uint32_t usb_ring_room(const usb_ring_t *r) { return r->size - (r->head - r->tail); }

/* The whole block, or nothing when less than `spare` bytes would be left. */
static inline bool usb_ring_put(usb_ring_t *r, const uint8_t *block, uint32_t bytes, uint32_t spare)
{
    if (usb_ring_room(r) < bytes + spare) return false;
    const uint32_t at = r->head & (r->size - 1u), before = r->size - at;
    if (bytes <= before) {
        memcpy(r->bytes + at, block, bytes);
    } else {
        memcpy(r->bytes + at, block, before);
        memcpy(r->bytes, block + before, bytes - before);
    }
    r->head += bytes;
    return true;
}

/* Also right when everything has gone out already: an empty packet then ends the transfer. */
static inline void usb_ring_end(usb_ring_t *r)
{
    if (r->last_end == r->head) return;
    r->last_end = r->head;
    if (r->end_due) return;
    r->end = r->head;
    r->end_due = true;
}

/* Length of the next packet: 64, less to end a transfer (0 too), or USB_RING_NOTHING. */
USB_RING_INLINE int usb_ring_packet(const usb_ring_t *r)
{
    const uint32_t to_end = r->end - r->tail;
    if (r->end_due && to_end < USB_RING_PACKET) return (int)to_end;
    return r->head - r->tail >= USB_RING_PACKET ? (int)USB_RING_PACKET : USB_RING_NOTHING;
}

/* The bytes at `skip` behind the first waiting one, up to the end of the ring. */
USB_RING_INLINE const uint8_t *usb_ring_piece(const usb_ring_t *r, uint32_t skip, uint32_t *bytes)
{
    const uint32_t at = (r->tail + skip) & (r->size - 1u);
    if (*bytes > r->size - at) *bytes = r->size - at;
    return r->bytes + at;
}

USB_RING_INLINE void usb_ring_sent(usb_ring_t *r, uint32_t bytes)
{
    r->tail += bytes;
    if (bytes == USB_RING_PACKET) return;
    r->end = r->last_end;
    r->end_due = r->end != r->tail;
}

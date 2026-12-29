/* The ring in front of the USB endpoint: order of the bytes, full packets, ends of transfers. */
#include <stdlib.h>
#include "check.h"
#include "usb_ring.h"

#define RING 2048u
#define ROW 104u                      /* bytes of a block; no divisor of a packet */
#define COUNT_START 0xFFFFFF00u       /* the counts of the ring wrap soon */

static uint8_t s_memory[RING], s_received[1u << 22];
static struct {
    uint32_t bytes, packets, ends;
    uint32_t unended;                 /* bytes since the last short packet: the program does not have them yet */
} s_host;

static usb_ring_t empty_ring(void)
{
    memset(&s_host, 0, sizeof(s_host));
    return (usb_ring_t){ .bytes = s_memory, .size = RING, .head = COUNT_START, .tail = COUNT_START,
                         .end = COUNT_START, .last_end = COUNT_START };
}

/* One packet, taken out as the interrupt does it. */
static bool send(usb_ring_t *r)
{
    const int packet = usb_ring_packet(r);
    if (packet == USB_RING_NOTHING) return false;
    const uint32_t bytes = (uint32_t)packet;
    for (uint32_t done = 0; done < bytes;) {
        uint32_t piece = bytes - done;
        const uint8_t *from = usb_ring_piece(r, done, &piece);
        memcpy(s_received + s_host.bytes + done, from, piece);
        done += piece;
    }
    s_host.bytes += bytes;
    s_host.unended += bytes;
    ++s_host.packets;
    if (bytes < USB_RING_PACKET) {
        ++s_host.ends;
        s_host.unended = 0;
    }
    usb_ring_sent(r, bytes);
    return true;
}

static void test_waits_for_a_full_packet(void)
{
    usb_ring_t r = empty_ring();
    const uint8_t row[ROW] = {1};
    CHECK(usb_ring_put(&r, row, 40, 0) && !send(&r));
    CHECK(usb_ring_put(&r, row, 104, 0) && send(&r) && send(&r) && !send(&r));
    CHECK(s_host.bytes == 128 && s_host.ends == 0);
    usb_ring_end(&r);
    CHECK(send(&r) && !send(&r) && s_host.bytes == 144 && s_host.ends == 1);
    usb_ring_end(&r);
    CHECK(!send(&r));                                  /* the transfer has ended already */
}

static void test_an_empty_packet_ends_full_ones(void)
{
    usb_ring_t r = empty_ring();
    const uint8_t block[128] = {1};
    CHECK(usb_ring_put(&r, block, 128, 0) && send(&r) && send(&r) && !send(&r));
    usb_ring_end(&r);
    CHECK(send(&r) && s_host.bytes == 128 && s_host.packets == 3 && s_host.ends == 1 && !send(&r));
}

static void test_an_end_asked_for_while_another_waits(void)
{
    usb_ring_t r = empty_ring();
    const uint8_t row[ROW] = {1};
    for (unsigned k = 0; k < 3; ++k) {
        CHECK(usb_ring_put(&r, row, 100, 0));
        usb_ring_end(&r);
    }
    while (send(&r)) {}
    CHECK(s_host.bytes == 300 && s_host.unended == 0);
    CHECK(s_host.ends == 2);                           /* the first, and the latest for all others */
}

/* An end is asked for every 25 packets, and the ring holds 32. */
static void test_ends_come_while_the_ring_is_never_empty(void)
{
    usb_ring_t r = empty_ring();
    const uint8_t row[ROW] = {1};
    for (unsigned k = 0; k < 1000; ++k) {
        while (usb_ring_put(&r, row, ROW, 0)) {}
        if (k % 25 == 0) usb_ring_end(&r);
        CHECK(send(&r));
    }
    CHECK(s_host.ends >= 15 && s_host.ends <= 40);
    usb_ring_end(&r);
    while (send(&r)) {}
    CHECK(s_host.unended == 0 && r.head == r.tail);    /* the last request counts too */
}

static void test_rows_leave_room_for_text(void)
{
    usb_ring_t r = empty_ring();
    const uint8_t row[ROW] = {1};
    unsigned rows = 0;
    while (usb_ring_put(&r, row, ROW, 256)) ++rows;
    CHECK(rows == (RING - 256) / ROW);
    CHECK(usb_ring_put(&r, row, 100, 0));
    CHECK(usb_ring_room(&r) == RING - rows * ROW - 100);
}

static uint8_t pattern(uint32_t k) { return (uint8_t)(k * 2654435761u >> 24); }

static void test_every_byte_arrives_in_order(void)
{
    usb_ring_t r = empty_ring();
    srand(1);
    uint8_t block[180];
    uint32_t put = 0;
    while (put < 3000000u) {
        const uint32_t bytes = 1u + (uint32_t)rand() % sizeof(block);
        for (uint32_t k = 0; k < bytes; ++k) block[k] = pattern(put + k);
        if (usb_ring_put(&r, block, bytes, (uint32_t)rand() % 300u)) put += bytes;
        if (rand() % 9 == 0) usb_ring_end(&r);
        for (int k = rand() % 4; k > 0 && send(&r); --k) {}
    }
    usb_ring_end(&r);
    while (send(&r)) {}
    CHECK(s_host.bytes == put && s_host.unended == 0);
    uint32_t right = 0;
    while (right < put && s_received[right] == pattern(right)) ++right;
    CHECK(right == put);
}

int main(void)
{
    test_waits_for_a_full_packet();
    test_an_empty_packet_ends_full_ones();
    test_an_end_asked_for_while_another_waits();
    test_ends_come_while_the_ring_is_never_empty();
    test_rows_leave_room_for_text();
    test_every_byte_arrives_in_order();
    return check_result("USB ring");
}

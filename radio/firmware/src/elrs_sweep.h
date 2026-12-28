/* Shared sync-channel capture. The board provides the recording buffers and
 * selects whether decoded RC values go to a monitor or configured outputs. */
#pragma once

static void rx_output(elrs_rx_t *rx, const uint8_t *d);

static bool rx_on_sync_hop(const elrs_rx_t *rx, unsigned hops_ahead) {
    return rx->sequence[(rx->index + hops_ahead) % ELRS_HOPS] == ELRS_SYNC_CHANNEL;
}
/* While the counter is unknown, leave enough time to be on the sync channel for the whole hop. */
static bool rx_before_sweep(const elrs_rx_t *rx) {
    return !rx->counter_known && rx_on_sync_hop(rx, 1) && rx->counter % RX_HOP_PACKETS >= 2;
}

typedef enum { RX_NOTHING, RX_STICKS, RX_SYNC } rx_kind_t;

/* Does a decoded packet belong where it was expected? Then output it or learn from it. */
static rx_kind_t rx_accept(elrs_rx_t *rx, int slot, const uint8_t *d) {
    const unsigned place = rx->counter % RX_HOP_PACKETS;
    if (slot > 0) { /* stick packets are keyed with their place in the hop */
        if ((unsigned)slot - 1 != place) return RX_NOTHING;
        rx_output(rx, d);
        return RX_STICKS;
    }
    if (slot < 0 || (d[0] & 3) != 2 || d[1] != rx->index) return RX_NOTHING;
    if (rx->counter_known ? d[2] != rx->counter : d[2] % RX_HOP_PACKETS != place) return RX_NOTHING;
    return rx_sync(rx, d) ? RX_SYNC : RX_NOTHING;
}

/* Record every packet of a hop on the sync channel before decoding any, so that a sync packet among them
 * is not missed. Returns whether any packet was valid. */
static bool rx_sweep(elrs_rx_t *rx) {
    struct {
        rx_record_t record;
        int64_t packet;
        uint8_t counter;
    } kept[RX_HOP_PACKETS];
    unsigned count = 0;
    bool any = false;
    const uint8_t index = rx->index;
    for (;; rx_advance(rx)) {
        if (rx_reachable(rx, ELRS_SYNC_CHANNEL) &&
            rx_record(rx, ELRS_SYNC_CHANNEL, rx->packet / RX_TIME_ONE + RX_LISTEN_US, RX_SWEEP_PAIRS, rx->sweep[count],
                      &kept[count].record)) {
            kept[count].packet = rx->packet;
            kept[count++].counter = rx->counter;
        }
        if (rx->counter % RX_HOP_PACKETS == RX_HOP_PACKETS - 1) break;
    }
    uint8_t last = rx->counter;
    for (unsigned i = 0; i < count; i++) {
        lora_frame_t frame;
        rx->tried++;
        const int64_t expected = kept[i].packet;
        const int slot = rx_decode(rx, &kept[i].record, &kept[i].packet, &frame);
        kept[i].packet = rx_clock(rx, expected, kept[i].packet);
        const uint8_t behind = (uint8_t)(last - kept[i].counter);
        rx->counter = (uint8_t)(last - behind);
        rx->packet = kept[i].packet;
        rx->index = index;
        const rx_kind_t kind = rx_accept(rx, slot, frame.data);
        if (kind != RX_NOTHING) {
            any = true;
            rx->received++;
        }
        if (kind == RX_SYNC) { /* renumber the packets still to be decoded */
            const uint8_t change = (uint8_t)(rx->counter - kept[i].counter);
            for (unsigned k = i; k < count; k++) kept[k].counter += change;
            last += change;
        }
        rx->packet += (int64_t)behind * (RX_PACKET_TIME + rx->pace);
        rx->counter = last;
    }
    return any;
}

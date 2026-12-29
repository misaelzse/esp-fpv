/* Shared, already-bound ExpressLRS 3.x / 250 Hz acquisition.
 * The board provides elrs_rx_t, rx_record(), rx_active() and its clock.
 * No profile discovery, pins or transmit functions belong in this file. */
#pragma once

/* The ADC also shows a strong signal half its sampling rate and all of it away, which is 8 and 16 channels, on both sides. */
#define RX_GHOST  8
#define RX_GHOSTS 4
#define RX_PLACES ((1 + RX_GHOSTS) * ELRS_HOPS / 80)

/* Decode the packet expected at *packet and correct that time. Returns what elrs_check does, or -1. */
static int rx_decode(const elrs_rx_t *rx, const rx_record_t *record, int64_t *packet, lora_frame_t *frame) {
    int32_t start = (int32_t)(*packet - record->start_us * RX_TIME_ONE);
    if (!lora_receive(record->samples, record->count, record->peak, &start, frame) || frame->failed) return -1;
    const int slot = elrs_check(frame->data, rx->uid, RX_HOP_PACKETS);
    if (slot >= 0) *packet = record->start_us * RX_TIME_ONE + start;
    return slot;
}
/* The first packet after a telemetry slot comes some 35 us late, and the decoder accepts 39 us. Following it
 * would leave the next ones out of reach, so one packet moves the clock only a little. */
static int64_t rx_clock(elrs_rx_t *rx, int64_t expected, int64_t heard) {
    int64_t change = heard - expected;
    if (change > RX_CLOCK_STEP) change = RX_CLOCK_STEP;
    if (change < -RX_CLOCK_STEP) change = -RX_CLOCK_STEP;
    rx->pace += (int32_t)change / RX_PACE_STEPS;
    if (rx->pace > RX_PACE_LIMIT) rx->pace = RX_PACE_LIMIT;
    if (rx->pace < -RX_PACE_LIMIT) rx->pace = -RX_PACE_LIMIT;
    return expected + change;
}
/* Record and decode the packet expected at rx->packet. */
static int rx_packet(elrs_rx_t *rx, unsigned channel, lora_frame_t *frame) {
    rx_record_t record;
    if (!rx_record(rx, channel, rx->packet / RX_TIME_ONE + RX_LISTEN_US, RX_WHOLE, NULL, &record)) return -1;
    return rx_decode(rx, &record, &rx->packet, frame);
}

static bool rx_reachable(const elrs_rx_t *rx, unsigned channel) {
    const int64_t ready = esp_timer_get_time() + RX_PREPARE_US + (rx->tuned == (int)channel ? 0 : RX_TUNE_US);
    return rx->packet / RX_TIME_ONE + RX_LISTEN_US >= ready;
}
static void rx_advance(elrs_rx_t *rx) {
    rx->packet += RX_PACKET_TIME + rx->pace;
    if (++rx->counter % RX_HOP_PACKETS == 0) rx->index = (rx->index + 1) % ELRS_HOPS;
}

/* The transmitter leaves these packets out for the receiver to answer, which this one never does. */
static bool rx_silent(const elrs_rx_t *rx) {
    return rx->counter_known && rx->denominator > 1 && rx->counter % rx->denominator == 0;
}

/* A sync packet tells the counter, the place in the sequence and how the switches are sent. */
static void rx_adopt(elrs_rx_t *rx, const uint8_t *d) {
    const unsigned ratio = d[3] >> 1 & 7; /* 0 off, 1 is 1:128, 7 is 1:2 */
    rx->denominator = ratio ? 1u << (8 - ratio) : 1;
    rx->hybrid = d[3] & 1;
    rx->index = d[1];
    rx->counter = d[2];
    rx->counter_known = true;
}
/* Only for a valid sync packet of this link. */
static bool rx_sync(elrs_rx_t *rx, const uint8_t *d) {
    if ((d[0] & 3) != 2 || d[4] != rx->uid[1] || d[5] != rx->uid[2] || d[1] >= ELRS_HOPS ||
        rx->sequence[d[1]] != ELRS_SYNC_CHANNEL)
        return false;
    rx_adopt(rx, d);
    return true;
}

/* Wait on the sync channel for a packet that tells its place in the hop. */
static bool rx_find_hop(elrs_rx_t *rx) {
    int64_t next_us = 0, glimpse_us = -RX_GLIMPSE_US, glimpse = 0;
    while (rx_active(rx)) {
        /* Once a packet has been seen, its period tells when to record the next ones. */
        if (esp_timer_get_time() - glimpse_us < RX_GLIMPSE_US) {
            rx->packet = glimpse;
            const int64_t ready = esp_timer_get_time() + RX_PREPARE_US;
            while (rx->packet / RX_TIME_ONE + RX_SEARCH_US < ready) rx->packet += RX_PACKET_TIME;
            next_us = rx->packet / RX_TIME_ONE + RX_SEARCH_US;
        }
        rx_record_t record;
        int32_t start;
        lora_frame_t frame;
        if (!rx_record(rx, ELRS_SYNC_CHANNEL, next_us, RX_WHOLE, NULL, &record)) continue;
        next_us = record.start_us + RX_SEARCH_STEP_US;
        if (!lora_find(record.samples, record.count, record.peak, &start)) continue;
        rx->preambles++;
        rx->packet = record.start_us * RX_TIME_ONE + start;
        int slot = rx_decode(rx, &record, &rx->packet, &frame);
        const int64_t seen = glimpse = rx->packet;
        glimpse_us = record.start_us;
        for (unsigned later = 1; slot < 0 && later < RX_HOP_PACKETS; later++) {
            rx->packet = seen + (int64_t)later * RX_PACKET_TIME;
            if (rx_reachable(rx, ELRS_SYNC_CHANNEL)) slot = rx_packet(rx, ELRS_SYNC_CHANNEL, &frame);
        }
        if (slot > 0) {
            rx->counter = (uint8_t)(slot - 1);
            return true;
        }
        if (slot == 0 && rx_sync(rx, frame.data)) return true;
    }
    return false;
}
/* Whether a packet is heard at `slot` of a later hop, if the search began at `place` of the sequence. */
static bool rx_heard_from(elrs_rx_t *rx, unsigned place, unsigned slot) {
    const uint8_t hop = rx->index;
    do rx_advance(rx);
    while (rx->index == hop || rx->counter % RX_HOP_PACKETS != slot ||
           !rx_reachable(rx, rx->sequence[(place + rx->index) % ELRS_HOPS]));
    lora_frame_t frame;
    return rx_packet(rx, rx->sequence[(place + rx->index) % ELRS_HOPS], &frame) - 1 == (int)slot;
}
/* The sync channel, and each of its ghosts, appears several times in the sequence. Try what each place
 * predicts for later hops. One packet is not enough: with a strong signal, a wrong place is right about
 * once in twenty. */
static bool rx_find_place(elrs_rx_t *rx) {
    static const int8_t offsets[1 + RX_GHOSTS] = {0, -2 * RX_GHOST, 2 * RX_GHOST, -RX_GHOST, RX_GHOST};
    uint8_t places[RX_PLACES];
    unsigned count = 0;
    if (rx->counter_known) return true;
    for (unsigned k = 0; k < sizeof(offsets); k++)
        for (unsigned i = 0; i < ELRS_HOPS && count < RX_PLACES; i++)
            if (rx->sequence[i] == ELRS_SYNC_CHANNEL + offsets[k]) places[count++] = (uint8_t)i;
    rx->index = 0; /* hops since the packet that was found */
    for (unsigned tries = 0; tries < RX_PLACE_ROUNDS * count && rx_active(rx); tries++) {
        const unsigned place = places[tries % count], slot = tries / count % RX_HOP_PACKETS;
        if (!rx_heard_from(rx, place, slot)) continue;
        rx->places++;
        unsigned hits = 0;
        for (unsigned k = 1; k <= RX_CONFIRM_TRIES && hits < RX_CONFIRM_HITS; k++)
            hits += rx_heard_from(rx, place, (slot + k) % RX_HOP_PACKETS);
        if (hits < RX_CONFIRM_HITS) continue;
        rx->index = (uint8_t)((place + rx->index) % ELRS_HOPS);
        return true;
    }
    return false;
}

/* Which switch a packet carries in Wide mode. 0 is AUX2. */
static unsigned rx_turn(uint8_t counter) {
    return ((counter & 7u) + (counter >> 3 & 1u)) % 8;
}

static void rx_set_uid(elrs_rx_t *rx, const uint8_t uid[4]) {
    memcpy(rx->uid, uid, sizeof(rx->uid));
    elrs_hop_sequence(uid, rx->sequence);
    rx->mirror = !(uid[3] & 1); /* the parity of the UID chooses the direction of the chirps */
}
static bool rx_find(elrs_rx_t *rx) {
    if (!rx_find_hop(rx)) return false;
    rx->candidates++;
    return rx_find_place(rx);
}

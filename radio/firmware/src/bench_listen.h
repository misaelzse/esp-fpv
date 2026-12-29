/* Listens for the drone in the packet that a control session leaves out for it, and reports what it said over USB.
 * Included by bench_radio.h. */
#pragma once

#define BENCH_LISTEN_MISSES 8 /* in a row, until the time of the answer is looked for again */
#define BENCH_SEARCH_US     160 /* from the packet to a recording that can hold the start of an answer */

/* When the answers begin, compared with the time of the packet that is left out. */
typedef struct {
    int offset;
    unsigned scans, preambles, captured, failed, good, misses, peak, longest;
    unsigned patience; /* misses in a row that a linked drone may have */
    bool tracking;
} bench_clock_t;

typedef struct {
    iq16_t *samples;
    unsigned count, peak;
    int64_t start_us;
} bench_recording_t;

static void bench_report(elrs_rx_t *rx, unsigned answers, const bench_telemetry_t *t, enum bench_reading kind) {
    char line[80];
    if (kind != BENCH_LINK) {
        snprintf(line, sizeof(line), "BR %u\n", answers);
        rx_send(rx, line);
    }
    if (kind == BENCH_LINK)
        snprintf(line, sizeof(line), "BL %u %u %u %u %d %u\n", answers, t->rssi1, t->rssi2, t->lq, t->snr,
                 (unsigned)t->model_match);
    else if (kind == BENCH_MODE)
        snprintf(line, sizeof(line), "BF %s\n", t->mode);
    else if (kind == BENCH_STATUS && t->celsius)
        snprintf(line, sizeof(line), "BS %u %lu\nBT %u %u\n", (unsigned)t->disable_count, (unsigned long)t->disable_flags,
                 t->celsius, t->load_percent);
    else if (kind == BENCH_STATUS)
        snprintf(line, sizeof(line), "BS %u %lu\n", (unsigned)t->disable_count, (unsigned long)t->disable_flags);
    else if (kind == BENCH_ATTITUDE)
        snprintf(line, sizeof(line), "BI %d %d %d\n", (int)t->roll_rad1e4, (int)t->pitch_rad1e4, (int)t->yaw_rad1e4);
    else if (kind == BENCH_BATTERY && t->from_msp)
        snprintf(line, sizeof(line), "BV %u %u %d %u\n", t->cells, t->centivolts, t->centiamps, t->mah);
    else if (kind == BENCH_BATTERY)
        snprintf(line, sizeof(line), "BB %u %u %u %u\n", t->decivolts, t->deciamps, t->mah, t->percent);
    else
        return;
    rx_send(rx, line);
}

static void bench_count(elrs_rx_t *rx, bench_clock_t *clock, const bench_telemetry_t *t) {
    char line[96];
    snprintf(line, sizeof(line), "BD %u %u %u %u %u %d %u %u %u\n", clock->captured, clock->failed, clock->preambles,
             clock->good, t->valid_crsf, clock->offset, clock->peak, clock->longest, t->data_count);
    rx_send(rx, line);
    snprintf(line, sizeof(line), "BM %u %u %u\n", t->attempted, t->requests, (unsigned)t->msp_confirm);
    rx_send(rx, line);
    clock->peak = 0;
}

static bool bench_record(int64_t when_us, bool mirror, bench_recording_t *recording) {
    long_result_t r;
    if (!hop_record((uint32_t)when_us, &r)) return false;
    const iq_piece_t pieces[] = {{LONG_LOWER, r.lower_end},
                                 {LONG_UPPER + r.lower_end, LONG_PAIRS - r.lower_end},
                                 {LONG_UPPER, r.upper_end}};
    recording->start_us = r.start_us;
    recording->samples = (iq16_t *)LONG_LOWER; /* in place of what was read already */
    recording->count = channel_filter(pieces, 3, mirror, recording->samples, &recording->peak);
    return true;
}
/* The start of an answer in a recording, in RX_TIME_ONE, and the offset that belongs to it. */
static int32_t bench_start(const bench_recording_t *recording, int64_t slot_us, int offset) {
    return (int32_t)(slot_us + offset - recording->start_us) * RX_TIME_ONE;
}
static int bench_offset(const bench_recording_t *recording, int64_t slot_us, int32_t start) {
    return (int)(recording->start_us - slot_us) + start / RX_TIME_ONE;
}

static void bench_find(bench_clock_t *clock, const bench_recording_t *recording, int64_t slot_us, int guess) {
    int32_t start = bench_start(recording, slot_us, guess);
    if (!lora_find(recording->samples, recording->count, recording->peak, &start)) return;
    const int offset = bench_offset(recording, slot_us, start);
    if (offset < -650 || offset > 400) return;
    clock->preambles++;
    clock->offset = offset;
    clock->tracking = true;
}
/* The clock of a linked drone stays right for longer than a session lasts without its answers. Before that, a preamble that
 * was none must not hold up the search. */
static bool bench_lost_time(const bench_clock_t *clock, const bench_telemetry_t *t) {
    return clock->misses >= (t->links >= 2 ? clock->patience : BENCH_LISTEN_MISSES);
}
static enum bench_reading bench_read_answer(bench_clock_t *clock, const bench_recording_t *recording, int64_t slot_us,
                                            int guess, bench_telemetry_t *t, const uint8_t uid[4]) {
    int32_t start = bench_start(recording, slot_us, guess);
    lora_frame_t frame;
    enum bench_reading kind = BENCH_NONE;
    if (lora_receive(recording->samples, recording->count, recording->peak, &start, &frame) && !frame.failed &&
        frame.fixed <= 6)
        kind = bench_accept(t, uid, frame.data, slot_us);
    if (kind) {
        clock->good++;
        clock->misses = 0;
        clock->tracking = true;
        clock->offset = bench_offset(recording, slot_us, start);
    } else if (clock->tracking && (++clock->misses, bench_lost_time(clock, t))) {
        clock->misses = 0;
        clock->tracking = false;
    }
    return kind;
}

/* Record the slot of an answer on the channel that is tuned, and read it. Recording and decoding take longer than one
 * packet. */
static void bench_listen(elrs_rx_t *rx, bench_telemetry_t *t, bench_clock_t *clock, const uint8_t uid[4], bool mirror,
                         int64_t slot_us) {
    static const int offsets[] = {-300, -200, -100, 0, -400, -250, -350, -150, -50, -450, 50};
    const bool search = !clock->tracking && clock->scans++ % 3 == 0;
    const int guess = clock->tracking ? clock->offset : offsets[(clock->scans - 1) % (sizeof(offsets) / sizeof(*offsets))];
    const int64_t began_us = esp_timer_get_time();
    bench_recording_t recording = {0};
    if (!bench_record(slot_us + (search ? BENCH_SEARCH_US : guess + RX_LISTEN_US), mirror, &recording)) {
        clock->failed++;
        return;
    }
    clock->captured++;
    if (recording.peak > clock->peak) clock->peak = recording.peak;
    if (search) {
        bench_find(clock, &recording, slot_us, guess);
    } else {
        const enum bench_reading kind = bench_read_answer(clock, &recording, slot_us, guess, t, uid);
        if (kind) bench_report(rx, clock->good, t, kind);
    }
    const unsigned took = (unsigned)(esp_timer_get_time() - began_us);
    if (took > clock->longest) clock->longest = took;
    if (clock->captured % 16 == 0) bench_count(rx, clock, t);
}

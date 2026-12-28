/* SPDX-License-Identifier: GPL-3.0-or-later
 * One received stream, two strictly separate proofs: RC and return telemetry.
 * A scheduled return is only an opportunity to listen. Never count it as received. */
#pragma once
#define RX_TIME_ONE 512
#define RX_PACKET_TIME (4000 * RX_TIME_ONE)
#define RX_HOP_PACKETS 4u
#define RX_LISTEN_US 1359
#define RX_SEARCH_US 550
#define RX_SEARCH_STEP_US 10300
#define RX_GLIMPSE_US 4000000
#define RX_PREPARE_US 130
#define RX_TUNE_US 950
#define RX_CLOCK_STEP (4 * RX_TIME_ONE)
#define RX_PACE_STEPS 32
#define RX_PACE_LIMIT (RX_PACKET_TIME / 10000)
#define RX_PLACE_ROUNDS 4u
#define RX_CONFIRM_TRIES 5u
#define RX_CONFIRM_HITS 3u
#define RX_GHOST 8
#define RX_PLACES (3 * ELRS_HOPS / 80)
#define RX_WHOLE (2 * RING_PAIRS)
#define RX_SWEEP_PAIRS 20480u
#define RX_SWEEP_SAMPLES (RX_SWEEP_PAIRS / CHANNEL_DECIMATION)

typedef struct {
    bool counter_known, hybrid, mirror;
    uint8_t uid[4], sequence[ELRS_HOPS], counter, index;
    unsigned denominator, preambles, candidates, places, locks;
    unsigned captures, failed, rc, syncs, trials, responses, links, crsf, peak;
    unsigned tried, received;
    iq16_t (*sweep)[RX_SWEEP_SAMPLES];
    int tuned;
    int32_t pace;
    int64_t packet, end, next_status, next_yield, last_rc, last_return;
    uint16_t channels[ELRS_CHANNELS];
    int64_t aux_at[4];
    bench_telemetry_t tlm;
    unsigned misses, return_preambles, scans;
    bool tracking_return;
    int offset;
} elrs_rx_t;

typedef struct {
    const iq16_t *samples;
    unsigned count, peak;
    int64_t start_us;
} rx_record_t;

static void status_line(elrs_rx_t *rx, const char *kind, int64_t now) {
    char line[208];
    snprintf(line, sizeof(line), "%s %" PRId64 " %u %u %u %u %u %u %u %u %u %u %u %u %u %d %d %d\n",
        kind, now/1000, rx->captures, rx->failed, rx->preambles, rx->locks, rx->rc,
        rx->syncs, rx->counter_known ? rx->denominator : 0, rx->trials, rx->responses,
        rx->links, rx->crsf, rx->peak, rx->return_preambles, rx->offset,
        rx->last_rc ? (int)((now-rx->last_rc)/1000) : -1,
        rx->last_return ? (int)((now-rx->last_return)/1000) : -1);
    rx->peak = 0;
    reply(line);
}

static bool rx_active(elrs_rx_t *rx) {
    int64_t now = esp_timer_get_time();
    if (now >= rx->end) return false;
    uint8_t b[64];
    if (usb_serial_jtag_read_bytes(b, sizeof(b), 0) > 0) {
        rx->end = 0; /* latched even when returning through nested acquisition loops */
        return false;
    }
    if (now >= rx->next_status) {
        status_line(rx, "STAT", now);
        rx->next_status = now + 200000;
    }
    if (now >= rx->next_yield) {
        vTaskDelay(1);
        rx->next_yield = now + 80000;
    }
    return true;
}

static bool rx_record(elrs_rx_t *rx, unsigned channel, int64_t when, unsigned limit,
                      iq16_t *out, rx_record_t *record) {
    if (channel >= 80 || limit < RING_PAIRS) return false;
    if (rx_recalibration_stale()) {
        calibrate_rx();
        rx->tuned = -1;
    }
    if (rx->tuned != (int)channel) {
        tune_rx(channel);
        rx->tuned = (int)channel;
    }
    capture_t c = {0};
    rx->captures++;
    if (!capture_window(when, &c)) {
        rx->failed++;
        return false;
    }
    const unsigned keep = limit - RING_PAIRS < c.end ? limit - RING_PAIRS : c.end;
    const iq_piece_t pieces[] = {{BANK0,c.split}, {BANK1+c.split,RING_PAIRS-c.split}, {BANK1,keep}};
    if (!out) out = (iq16_t *)BANK0;
    record->samples = out;
    record->start_us = c.start;
    record->count = channel_filter(pieces, 3, rx->mirror, out, &record->peak);
    if (rx->peak < record->peak) rx->peak = record->peak;
    return true;
}

#include "elrs_acquire.h"

static void rx_output(elrs_rx_t *rx, const uint8_t *d) {
    const int64_t now = esp_timer_get_time();
    elrs_channels(d, rx->counter, rx->denominator, rx->hybrid, rx->channels);
    unsigned aux = rx->hybrid ? (d[6] >> 3) & 7 : rx_turn(rx->counter);
    if (rx->counter_known && aux < 4) rx->aux_at[aux] = now;
    rx->rc++;
    rx->last_rc = now;
    char line[112];
    int size = snprintf(line, sizeof(line), "C %" PRId64, now/1000);
    for (unsigned i = 0; i < 9; i++) {
        const bool fresh = i < 5 || (rx->counter_known && rx->aux_at[i-5] && now-rx->aux_at[i-5] < 500000);
        size += snprintf(line+size, sizeof(line)-size, " %u", fresh ? (unsigned)rx->channels[i] : 0);
    }
    strcpy(line+size, "\n");
    reply(line);
}

static void return_reading(elrs_rx_t *rx, enum bench_reading kind, int64_t now) {
    const bench_telemetry_t *t = &rx->tlm;
    char line[112];
    rx->responses++;
    rx->last_return = now;
    if (kind == BENCH_LINK) {
        rx->links++;
        snprintf(line, sizeof(line), "LINK %" PRId64 " %u %u %u %d %u\n",
                 now/1000, t->lq, t->rssi1, t->rssi2, t->snr, (unsigned)t->model_match);
    } else if (kind == BENCH_BATTERY) {
        snprintf(line, sizeof(line), "BAT %" PRId64 " %u %d %u\n", now/1000,
                 t->from_msp ? t->centivolts : t->decivolts*10,
                 t->from_msp ? t->centiamps : (int)t->deciamps*10, t->mah);
    } else if (kind == BENCH_MODE) {
        snprintf(line, sizeof(line), "MODE %" PRId64 " %s\n", now/1000, t->mode);
    } else if (kind == BENCH_ATTITUDE) {
        snprintf(line, sizeof(line), "ATT %" PRId64 " %d %d %d\n", now/1000,
                 (int)t->pitch_rad1e4, (int)t->roll_rad1e4, (int)t->yaw_rad1e4);
    } else {
        // A verified fragment proves the return path immediately, even if
        // no complete sensor value is available in this slot.
        snprintf(line, sizeof(line), "RX %" PRId64 "\n", now/1000);
    }
    reply(line);
}

/* Only use return slots announced on the paired, live RC link.
 * The flight receiver's clock has its own phase. A preamble may establish
 * timing, but only a valid type-3 frame can count as a return. */
static void listen_return(elrs_rx_t *rx) {
    const int64_t when = rx->packet / RX_TIME_ONE;
    const unsigned channel = rx->sequence[rx->index];
    const bool search = !rx->tracking_return && (rx->scans++ % 3u == 0);
    static const int offsets[] = {-300,0,-150,100,-400,-50,-200,50,-100,-250,-350};
    const int guess = rx->tracking_return ? rx->offset :
                      offsets[(rx->scans-1) % (sizeof(offsets)/sizeof(*offsets))];
    // At 250 Hz and 1:64, skipping one reply costs 256 ms. Start late
    // enough to also decode data in the acquisition buffer. Alternate
    // with an early preamble window for receivers with a longer lead.
    const int window = search ? (rx->scans % 6u == 1 ? 510 : 160) : guess+RX_LISTEN_US;
    rx_record_t r;
    rx->trials++;
    if (!rx_record(rx, channel, when + window, RX_WHOLE, NULL, &r)) return;
    int32_t start = (int32_t)(when + guess - r.start_us) * RX_TIME_ONE;
    if (search) {
        if (!lora_find(r.samples,r.count,r.peak,&start)) return;
        int delta = (int)(r.start_us-when) + start / RX_TIME_ONE;
        if (delta < -650 || delta > 450) return;
        rx->return_preambles++;
        rx->offset = delta;
        rx->tracking_return = true;
    }
    lora_frame_t frame;
    enum bench_reading kind = BENCH_NONE;
    int64_t now = esp_timer_get_time();
    unsigned old = rx->tlm.valid_crsf;
    if (lora_receive(r.samples,r.count,r.peak,&start,&frame) && !frame.failed && frame.fixed <= 6)
        kind = bench_accept(&rx->tlm,rx->uid,frame.data,now);
    if (kind != BENCH_NONE) {
        rx->offset = (int)(r.start_us-when) + start / RX_TIME_ONE;
        rx->tracking_return = true;
        rx->misses = 0;
        rx->crsf += rx->tlm.valid_crsf - old;
        return_reading(rx, kind, now);
    } else if (!search && rx->tracking_return && ++rx->misses >= 6) {
        rx->tracking_return = false;
        rx->misses = 0;
    }
}

#include "elrs_sweep.h"

static void choose_next(elrs_rx_t *rx) {
    do rx_advance(rx);
    while (!rx_reachable(rx, rx->sequence[rx->index]) || (rx->sweep && rx_before_sweep(rx)));
    if (!rx->counter_known) return;
    /* Leave room for the downlink. Do not starve RC at high ratios. */
    const int64_t now = esp_timer_get_time();
    if (rx->denominator > 1 && rx->last_rc && now-rx->last_rc < 36000) {
        unsigned ahead = (rx->denominator - rx->counter % rx->denominator) % rx->denominator;
        if (ahead <= 2) {
            while (ahead--) rx_advance(rx);
            return;
        }
    }
    if (rx_silent(rx)) rx_advance(rx);
    if (rx->hybrid) return;
    const int64_t packet = rx->packet;
    const uint8_t index = rx->index, counter = rx->counter;
    for (unsigned i = 0; i < 3; ++i, rx_advance(rx)) {
        if (rx_silent(rx)) break;
        unsigned aux = rx_turn(rx->counter);
        if (aux < 4 && (!rx->aux_at[aux] || now - rx->aux_at[aux] >= 150000)) return;
    }
    rx->packet = packet;
    rx->counter = counter;
    rx->index = index;
}

static void follow(elrs_rx_t *rx) {
    int64_t until = esp_timer_get_time() + 1200000;
    while (rx_active(rx) && esp_timer_get_time() < until) {
        choose_next(rx);
        if (rx_silent(rx)) {
            if (rx->last_rc && esp_timer_get_time()-rx->last_rc < 200000) listen_return(rx);
            continue;
        }
        /* Until we have the nonce, a single sample per hop can repeatedly
         * miss the sync packet and delay all switch and return readings. */
        if (!rx->counter_known && rx->sweep && rx_on_sync_hop(rx,0)) {
            if (rx_sweep(rx)) until = esp_timer_get_time() + 1200000;
            if (rx->counter_known) rx->syncs++;
            continue;
        }
        lora_frame_t f;
        const int64_t predicted = rx->packet;
        const int slot = rx_packet(rx,rx->sequence[rx->index],&f);
        const rx_kind_t kind = rx_accept(rx,slot,f.data);
        if (kind != RX_NOTHING) {
            if (kind == RX_SYNC) rx->syncs++;
            rx->packet = rx_clock(rx,predicted,rx->packet);
            until = esp_timer_get_time() + 1200000;
        } else rx->packet = predicted;
    }
}

static void watch(unsigned seconds) {
    uint8_t uid[4];
    if (!elrs_uid_load(uid)) { reply("ERR profile\n"); return; }
    radio_start();
    elrs_rx_t rx = {.tuned=-1, .end=esp_timer_get_time()+(int64_t)seconds*1000000};
    /* With limited free heap, single-packet acquisition remains available. */
    rx.sweep = malloc(RX_HOP_PACKETS * sizeof(*rx.sweep));
    rx_set_uid(&rx,uid);
    explicit_bzero(uid,sizeof(uid));
    reply("WATCHING\n");
    while (rx_active(&rx)) {
        rx.counter_known = rx.hybrid = rx.tracking_return = false;
        rx.scans = 0;
        rx.last_rc = rx.last_return = rx.pace = rx.offset = rx.misses = 0;
        rx.denominator = 1;
        memset(&rx.tlm,0,sizeof(rx.tlm));
        memset(rx.aux_at,0,sizeof(rx.aux_at));
        memset(rx.channels,0,sizeof(rx.channels));
        if (!rx_find(&rx)) continue;
        rx.locks++;
        if (rx.counter_known) rx.syncs++;
        reply("LOCK\n");
        follow(&rx);
        if (esp_timer_get_time() < rx.end) reply("LOST\n");
    }
    status_line(&rx,"END",esp_timer_get_time());
    free(rx.sweep);
    explicit_bzero(&rx,sizeof(rx));
}

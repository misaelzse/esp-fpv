/* USB-only, paired 250 Hz bench. The host sends fresh controls, never RF
 * packets. There is no MSP or flight-controller USB connection here. */
#pragma once
#include "bench_protocol.h"

#define BENCH_TRIM_KHZ 65
#define BENCH_TAIL_US  240000

typedef struct {
    int offset;
    unsigned scans, preambles, captured, failed, good, misses, peak, longest;
    bool tracking;
} bench_clock_t;

static void bench_tlm_sample(bench_state_t *b, const uint8_t uid[4], unsigned channel, int64_t when,
                             bench_clock_t *clock) {
    elrs_rx_t *rx = &elrs_rx;
    const bool search = !clock->tracking && (clock->scans++ % 3 == 0);
    static const int offsets[] = {-300, -200, -100, 0, -400, -250, -350, -150, -50, -450, 50};
    const int guess = clock->tracking ? clock->offset :
        offsets[(clock->scans - 1) % (sizeof(offsets)/sizeof(*offsets))];
    const int64_t began = esp_timer_get_time();
    lo_move(RX_FIRST_MHZ + channel, 400 + BENCH_TRIM_KHZ);
    long_result_t r;
    if (!hop_record((uint32_t)(when + (search ? 160 : guess + RX_LISTEN_US)), &r)) {
        clock->failed++;
        return;
    }
    const iq_piece_t pieces[] = {
        {LONG_LOWER, r.lower_end}, {LONG_UPPER + r.lower_end, LONG_PAIRS - r.lower_end},
        {LONG_UPPER, r.upper_end}};
    iq16_t *samples = (iq16_t *) LONG_LOWER;
    unsigned peak = 0;
    const unsigned count = channel_filter(pieces, 3, tx_mirror(uid, false), samples, &peak);
    clock->captured++;
    if (peak > clock->peak) clock->peak = peak;
    int32_t start = (int32_t)(when + guess - r.start_us) * RX_TIME_ONE;
    if (search) {
        if (lora_find(samples, count, peak, &start)) {
            const int delta = (int)(r.start_us - when) + start / RX_TIME_ONE;
            if (delta >= -650 && delta <= 400) {
                clock->preambles++;
                clock->offset = delta;
                clock->tracking = true;
            }
        }
    } else {
        lora_frame_t frame;
        enum bench_reading kind = BENCH_NONE;
        if (lora_receive(samples, count, peak, &start, &frame) && !frame.failed && frame.fixed <= 6)
            kind = bench_accept(&b->tlm, uid, frame.data, when);
        if (kind) {
            clock->good++;
            clock->tracking = true;
            clock->misses = 0;
            clock->offset = (int)(r.start_us - when) + start / RX_TIME_ONE;
            const bench_telemetry_t *t = &b->tlm;
            char line[80];
            if (kind != BENCH_LINK) {
                snprintf(line, sizeof(line), "BR %u\n", clock->good);
                rx_send(rx, line);
            }
            if (kind == BENCH_LINK) {
                snprintf(line, sizeof(line), "BL %u %u %u %u %d %u\n", clock->good, t->rssi1, t->rssi2,
                         t->lq, t->snr, (unsigned)t->model_match);
                rx_send(rx, line);
            } else if (kind == BENCH_MODE) {
                snprintf(line, sizeof(line), "BF %s\n", t->mode);
                rx_send(rx, line);
            } else if (kind == BENCH_STATUS) {
                snprintf(line, sizeof(line), "BS %u %lu\n", (unsigned)t->disable_count,
                         (unsigned long)t->disable_flags);
                rx_send(rx, line);
            } else if (kind == BENCH_ATTITUDE) {
                snprintf(line, sizeof(line), "BI %d %d %d\n", (int)t->roll_rad1e4, (int)t->pitch_rad1e4,
                         (int)t->yaw_rad1e4);
                rx_send(rx, line);
            } else if (kind == BENCH_BATTERY) {
                if (t->from_msp)
                    snprintf(line, sizeof(line), "BV %u %u %d %u\n", t->cells, t->centivolts, t->centiamps, t->mah);
                else snprintf(line, sizeof(line), "BB %u %u %u %u\n", t->decivolts, t->deciamps, t->mah, t->percent);
                rx_send(rx, line);
            }
        } else if (clock->tracking && ++clock->misses >= 8) {
            clock->tracking = false;
            clock->misses = 0;
        }
    }
    const unsigned took = (unsigned)(esp_timer_get_time() - began);
    if (took > clock->longest) clock->longest = took;
    if (clock->captured % 16 == 0) {
        char line[96];
        snprintf(line, sizeof(line), "BD %u %u %u %u %u %d %u %u %u\n",
                 clock->captured, clock->failed, clock->preambles, clock->good, b->tlm.valid_crsf,
                 clock->offset, clock->peak, clock->longest, b->tlm.data_count);
        rx_send(rx, line);
        snprintf(line, sizeof(line), "BM %u %u %u\n", b->tlm.attempted, b->tlm.requests,
                 (unsigned)b->tlm.msp_confirm);
        rx_send(rx, line);
        clock->peak = 0;
    }
}

static void bench_usb(bench_state_t *b, int64_t now) {
    char line[64];
    const int result = burst_serial_poll_line(line, sizeof(line));
    if (result < 0 || burst_serial_port() != BURST_SERIAL_USB) {
        bench_cancel(b);
        return;
    }
    if (!result || b->stopped) return;
    if (!bench_line(b, line, now)) return; /* also handles STOP, immediately */
    bench_ack(b, now, line);
    rx_send(&elrs_rx, line);
}

static void bench_run(const uint8_t uid[4]) {
    static uint8_t sequence[ELRS_HOPS];
    elrs_rx_t *rx = &elrs_rx;
    rx->head = rx->tail = 0;
    tx_stream_t *stream = tx_allocate(tx_mirror(uid, false), 9);
    if (!stream) return;
    elrs_hop_sequence(uid, sequence);
    pair_button_begin();
    lora_track_init();
    prepare_rx();
    bench_state_t b = {.last_usb = esp_timer_get_time(), .request = bench_idle};
    bench_clock_t clock = {0};
    reply("BENCH65 READY 2\n");
    /* A handshake alone must never transmit. */
    while (!b.sequence && !b.stopped) {
        const int64_t now = esp_timer_get_time();
        bench_watch(&b, now, !gpio_get_level(PAIR_BUTTON));
        bench_usb(&b, now);
        if (!b.sequence) vTaskDelay(1);
    }
    if (b.stopped) {
        heap_caps_free(stream);
        reply("BEND 0 0 0 0 0\n");
        return;
    }
    const burst_gain_mode_t old_mode = gain_mode;
    const unsigned old_gain = gain_code;
    gain_mode = GAIN_MANUAL;
    gain_code = 40;
    rx_watchdog(rx, true);
    /* Four hop-specific CRCs + four for AUX2/ACK, one for sync/query.
     * Reuse only after comparing the complete signed packet. */
    uint8_t cached[8][LORA_BYTES] = {0};
    unsigned valid = 0;
    unsigned tuned = sequence[0], sent = 0, syncs = 0, missed = 0;
    tx_tune(tuned, BENCH_TRIM_KHZ);
    const uint32_t owner = tx_on();
    bool transmitting = true;
    const int64_t start = esp_timer_get_time() + 900;
    int64_t end = 0;
    for (unsigned n = 0;; n++) {
        const int64_t now = esp_timer_get_time(), when = start + (int64_t)n * TX_PACKET_US;
        wdt_hal_write_protect_disable(&rx->watchdog);
        wdt_hal_feed(&rx->watchdog);
        wdt_hal_write_protect_enable(&rx->watchdog);
        bench_watch(&b, now, !gpio_get_level(PAIR_BUTTON));
        if (!b.stopped) bench_usb(&b, now);
        if (burst_serial_port() == BURST_SERIAL_USB) rx_pump(rx);
        if (b.stopped && !end) end = now + BENCH_TAIL_US;
        if (end && now >= end) break;
        if (now > when) { missed++; continue; }
        const unsigned index = n / 4 % ELRS_HOPS, channel = sequence[index];
        if (n && !(n % 16)) {
            /* Leave the slot silent even if we need the next sync or are stopping.
             * The single-core ADC + filter + demodulator may take more than a slot.
             * Never move the RF clock or silently discard a whole sync dwell. */
            if (!end && channel != ELRS_SYNC_CHANNEL) {
                if (transmitting) tx_off(owner);
                transmitting = false;
                bench_tlm_sample(&b, uid, channel, when, &clock);
            }
            continue;
        }
        if (!transmitting || tuned != channel) {
            if (transmitting) tx_off(owner);
            phy_set_freq(TX_FIRST_MHZ + channel, TX_OFFSET_KHZ + BENCH_TRIM_KHZ);
            rom_pbus_workmode();
            rom_pbus_xpd_tx_off();
            rom_pbus_xpd_rx_on(1);
            (void)tx_on();
            tuned = channel;
            transmitting = true;
        }
        uint8_t data[LORA_BYTES];
        const bool sync = channel == ELRS_SYNC_CHANNEL && n % 4 == 1;
        unsigned plan = 8;
        const bool request = n%16 == 10 && !end && bench_query(&b, now);
        if (request && b.tlm.query_status)
            elrs_status_request(uid, b.tlm.request_final, (uint8_t)b.tlm.requests, data);
        else if (request) elrs_battery_request(uid, b.tlm.request_final, (uint8_t)b.tlm.requests, data);
        else if (sync) elrs_bench_sync(uid, (uint8_t)index, (uint8_t)n, data);
        else {
            const bench_controls_t c = b.request;
            const uint16_t sticks[4] = {c.roll - 988, c.pitch - 988,
                                        c.throttle == 1000 ? 0 : c.throttle - 988, c.yaw - 988};
            elrs_bench_sticks(uid, (uint8_t)n, sticks, b.armed_request, c.horizon, b.tlm.confirm, data);
            plan = n%4 + ((data[6] & 64) ? 4 : 0);
        }
        if (plan == 8 || !(valid & (1u<<plan)) || memcmp(cached[plan], data, LORA_BYTES)) {
            lora_plan(data, LORA_SYNC_ELRS, stream->plans + plan);
            if (plan < 8) {
                memcpy(cached[plan], data, LORA_BYTES);
                valid |= 1u<<plan;
            }
        }
        if (esp_timer_get_time() >= when) { missed++; continue; }
        tx_send(stream, stream->plans + plan, when);
        if (request) {
            b.tlm.request_waiting = true;
            b.tlm.attempted++;
        }
        sent++;
        syncs += sync;
    }
    if (transmitting) tx_off(owner);
    gain_mode = old_mode;
    gain_code = old_gain;
    tx_finish(stream);
    char line[90];
    snprintf(line, sizeof(line), "BEND %u %u %u %u %u\n", sent, syncs, missed, clock.captured, clock.good);
    reply(line);
}

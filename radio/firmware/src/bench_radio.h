/* A control session with a paired drone at 250 Hz, from BENCH65 to BEND. Included by control_command.h.
 *
 * The host sends fresh controls, never packets. Nothing is transmitted before the first of them, and the session ends when
 * they stop (bench_protocol.h). One packet in sixteen is left out for the answer of the drone.
 *
 * Two packets are 672 us apart. A new channel is chosen first, so that the synthesizer settles while the packet is made. */
#pragma once
#include "bench_protocol.h"
#include "lora_send.h"
#include "stored_tuning.h"
#include "bench_listen.h"

#define BENCH_PACKET_US      4000
#define BENCH_ANSWER_RATIO   16
#define BENCH_QUERY_PLACE    10     /* in a round of sixteen packets */
#define BENCH_OFFSET_KHZ     465    /* 65 kHz above the nominal channel, sending and listening */
#define BENCH_LOWEST_CHANNEL 2      /* 2402.4 MHz. The packets of the two channels below are left out */
#define BENCH_GAIN           40     /* of the receive path */
#define BENCH_BEGIN_US       2000   /* from the first controls to the first packet */
#define BENCH_LATEST_US      40     /* receivers still understand a packet that is this late */
#define BENCH_DISARM_US      240000 /* a session that ends while it asks to arm sends disarmed packets for this long */

typedef struct {
    elrs_rx_t *rx; /* for its watchdog and its queue of lines */
    const uint8_t *uid;
    uint8_t sequence[ELRS_HOPS];
    bool mirror;
    bench_state_t state;
    bench_clock_t clock;
    lora_plan_t plan;
    unsigned channel;
    bool settled;
    int64_t moved_us;
    int64_t disarm_until_us;
    unsigned sent, syncs, missed;
    burst_gain_mode_t old_mode;
    unsigned old_gain, old_mhz;
} bench_run_t;

/* Find the tuning of every channel, which takes some 100 ms. Only the receive path is open. */
static void bench_learn_channels(bench_run_t *run) {
    for (unsigned channel = 0; channel < TUNING_CHANNELS; channel++) {
        rx_feed(run->rx);
        stored_tuning_search(channel, RX_FIRST_MHZ + channel, BENCH_OFFSET_KHZ);
        run->channel = channel;
    }
    run->settled = true;
}
static void bench_move(bench_run_t *run, unsigned channel) {
    if (run->channel == channel) return;
    stored_tuning_set(channel);
    run->channel = channel;
    run->moved_us = esp_timer_get_time();
    run->settled = false;
}
static void bench_settle(bench_run_t *run) {
    if (run->settled) return;
    while (esp_timer_get_time() - run->moved_us < HOP_SETTLE_US) {}
    if (!stored_tuning_locked()) stored_tuning_search(run->channel, RX_FIRST_MHZ + run->channel, BENCH_OFFSET_KHZ);
    run->settled = true;
}

static void bench_usb(bench_run_t *run, int64_t now) {
    bench_state_t *b = &run->state;
    char line[64];
    const int result = burst_serial_poll_line(line, sizeof(line));
    if (result < 0 || burst_serial_port() != BURST_SERIAL_USB) {
        bench_cancel(b);
        return;
    }
    if (!result || !bench_line(b, line, now)) return;
    bench_ack(b, now, line);
    rx_send(run->rx, line);
}
/* Whatever can end the session: the button, the age of the controls, the link and what the host says. */
static void bench_look(bench_run_t *run) {
    bench_state_t *b = &run->state;
    const int64_t now = esp_timer_get_time();
    rx_feed(run->rx);
    if (b->stopped) return;
    bench_watch(b, now, !gpio_get_level(PAIR_BUTTON));
    if (!b->stopped) bench_usb(run, now);
    if (burst_serial_port() == BURST_SERIAL_USB) rx_pump(run->rx);
}
static bool bench_over(const bench_run_t *run) {
    return run->state.stopped && esp_timer_get_time() >= run->disarm_until_us;
}

/* Sticks, a sync packet in the second place of a hop on the sync channel, or half of a question to the drone. */
static void bench_send(bench_run_t *run, unsigned n, unsigned index, int64_t when_us) {
    bench_state_t *b = &run->state;
    bench_telemetry_t *t = &b->tlm;
    const uint8_t *uid = run->uid, counter = (uint8_t)n;
    uint8_t data[LORA_BYTES];
    const bool request = n % BENCH_ANSWER_RATIO == BENCH_QUERY_PLACE && bench_query(b, esp_timer_get_time());
    const bool sync = !request && run->channel == ELRS_SYNC_CHANNEL && n % 4 == 1;
    if (request && t->query_status) elrs_status_request(uid, t->request_final, (uint8_t)t->requests, data);
    else if (request) elrs_battery_request(uid, t->request_final, (uint8_t)t->requests, data);
    else if (sync) elrs_bench_sync(uid, (uint8_t)index, counter, data);
    else {
        const bench_controls_t c = b->request;
        const uint16_t sticks[4] = {c.roll - 988, c.pitch - 988, c.throttle == 1000 ? 0 : c.throttle - 988, c.yaw - 988};
        elrs_bench_sticks(uid, counter, sticks, b->armed_request, c.horizon, t->confirm, data);
    }
    lora_plan(data, &run->plan);
    bench_settle(run);
    if (!tx_send(&run->plan, run->mirror, run->channel, when_us, when_us + BENCH_LATEST_US)) {
        run->missed++;
        return;
    }
    run->sent++;
    run->syncs += sync;
    if (request) {
        t->request_waiting = true;
        t->attempted++;
    }
    if (!request && !sync && b->armed_request) run->disarm_until_us = when_us + BENCH_DISARM_US;
}

static void bench_transmit(bench_run_t *run) {
    bench_state_t *b = &run->state;
    const int64_t begin_us = esp_timer_get_time() + BENCH_BEGIN_US;
    for (unsigned n = 0; !bench_over(run); n++) {
        const int64_t when_us = begin_us + (int64_t)n * BENCH_PACKET_US;
        const unsigned index = n / 4 % ELRS_HOPS, channel = run->sequence[index];
        const bool answer = n && n % BENCH_ANSWER_RATIO == 0;
        const bool sends = !answer && channel >= BENCH_LOWEST_CHANNEL;
        if (sends) bench_move(run, channel);
        bench_look(run);
        if (bench_over(run)) return;
        if (esp_timer_get_time() > when_us) {
            run->missed++;
        } else if (sends) {
            bench_send(run, n, index, when_us);
        } else if (answer && !b->stopped && channel != ELRS_SYNC_CHANNEL) { /* the sync packet follows there */
            lo_move(RX_FIRST_MHZ + channel, BENCH_OFFSET_KHZ); /* also opens the receive path */
            run->channel = channel;
            run->settled = true;
            bench_listen(run->rx, &b->tlm, &run->clock, run->uid, run->mirror, when_us);
        } else {
            while (esp_timer_get_time() < when_us && !bench_over(run)) bench_look(run);
        }
    }
}

/* The receive path at a fixed gain. Its calibration is done in the middle of the band. */
static void bench_radio_open(bench_run_t *run) {
    run->old_mode = gain_mode;
    run->old_gain = gain_code;
    run->old_mhz = frequency_mhz;
    gain_mode = GAIN_MANUAL;
    gain_code = BENCH_GAIN;
    frequency_mhz = RX_CENTER_MHZ;
    rx_ready = false;
    rx_watchdog(run->rx, true);
    prepare_rx();
    bench_learn_channels(run);
}
static void bench_radio_close(bench_run_t *run) {
    rx_watchdog(run->rx, false);
    gain_mode = run->old_mode;
    gain_code = run->old_gain;
    frequency_mhz = run->old_mhz;
    rx_ready = false;
    prepare_rx();
}

/* Returns an error reply, or NULL after a session. */
static const char *bench_run(const uint8_t uid[4]) {
    bench_run_t *run = heap_caps_calloc(1, sizeof(*run), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (!run) return "ERR bench\n";
    bench_state_t *b = &run->state;
    run->rx = &elrs_rx;
    run->rx->head = run->rx->tail = 0;
    run->uid = uid;
    run->mirror = !(uid[3] & 1); /* the parity of the UID chooses the direction of the chirps */
    elrs_hop_sequence(uid, run->sequence);
    pair_button_begin();
    lora_track_init();
    bench_radio_open(run);
    b->request = bench_idle;
    b->last_usb = esp_timer_get_time();
    reply("BENCH65 READY 2\n");
    while (!b->sequence && !b->stopped) {
        bench_look(run);
        if (!b->sequence) vTaskDelay(1);
    }
    if (!b->stopped) bench_transmit(run);
    bench_radio_close(run);
    char line[90];
    snprintf(line, sizeof(line), "BEND %u %u %u %u %u\n", run->sent, run->syncs, run->missed, run->clock.captured,
             run->clock.good);
    reply(line);
    memset(run, 0, sizeof(*run));
    heap_caps_free(run);
    return NULL;
}

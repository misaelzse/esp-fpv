/* SPDX-License-Identifier: GPL-3.0-or-later
 * The USB protocol, receiver clock, checksum, stick limits and telemetry
 * validation are shared with the C3. This TX profile is always disarmed. */
#include "bench8266.h"
#include "bench_protocol.h"
#include "lora_modulator.h"

static bench_state_t bench;
static uint8_t model[4], hops[ELRS_HOPS];
static unsigned answers;
static int64_t opened;
static bool query;

void tx_reset(const uint8_t uid[4], int64_t now) {
    memset(&bench, 0, sizeof(bench));
    bench.request = bench_idle;
    opened = bench.last_usb = now;
    memcpy(model, uid, sizeof(model));
    elrs_hop_sequence(uid, hops);
    answers = 0;
    query = false;
}

bool tx_poll(int64_t now, bool button) {
    bench_watch(&bench, now, button || now - opened >= 600000000);
    return !bench.stopped;
}

bool tx_started(void) { return bench.sequence && !bench.stopped; }

bool tx_input(const char *line, int64_t now, char reply[64]) {
    reply[0] = 0;
    if (!tx_poll(now, false)) return false;
    const size_t length = strlen(line);
    if (!length || line[length-1] != '0' || !bench_line(&bench, line, now)
            || bench.request.arm || bench.holding || bench.armed_request) {
        bench_cancel(&bench);
        return false;
    }
    bench_ack(&bench, now, reply);
    return true;
}

bool tx_slot(unsigned n, int64_t now, bench_slot_t *out) {
    if (!tx_started() || !tx_poll(now, false)) return false;
    unsigned index = (n / 4) % ELRS_HOPS;
    out->channel = hops[index];
    out->sync = out->channel == ELRS_SYNC_CHANNEL && n % 4 == 1;
    out->receive = n && n % 16 == 0;
    query = false;
    if (out->receive) return true;
    uint8_t packet[8];
    query = n % 16 == 10 && bench_query(&bench, now);
    if (query && bench.tlm.query_status)
        elrs_status_request(model, bench.tlm.request_final, (uint8_t)bench.tlm.requests, packet);
    else if (query) elrs_battery_request(model, bench.tlm.request_final, (uint8_t)bench.tlm.requests, packet);
    else if (out->sync) elrs_bench_sync(model, (uint8_t)index, (uint8_t)n, packet);
    else {
        const bench_controls_t c = bench.request;
        const uint16_t sticks[4] = {c.roll-988, c.pitch-988, c.throttle == 1000 ? 0 : c.throttle-988, c.yaw-988};
        elrs_bench_sticks(model, (uint8_t)n, sticks, false, c.horizon, bench.tlm.confirm, packet);
        if (packet[6] & 0x80) { bench_cancel(&bench); return false; }
    }
    static const uint8_t prefix[21] = {[14]=8, 16, 64, 64, 65, 1, 1};
    memcpy(out->symbols, prefix, sizeof(prefix));
    lora_payload_symbols(packet, out->symbols + 21);
    return true;
}

void tx_result(bool sent) {
    if (sent && query) {
        bench.tlm.request_waiting = true;
        bench.tlm.attempted++;
    }
    query = false;
}

bool tx_reply(const uint8_t packet[8], int64_t now, char out[100]) {
    out[0] = 0;
    if (!tx_started() || !tx_poll(now, false)) return false;
    bench_telemetry_t *t = &bench.tlm;
    enum bench_reading kind = bench_accept(t, model, packet, now);
    if (kind == BENCH_NONE) return false;
    answers++;
    if (kind == BENCH_LINK) {
        snprintf(out, 100, "BL %u %u %u %u %d %u\n", answers, t->rssi1, t->rssi2,
                 t->lq, t->snr, (unsigned)t->model_match);
        if (!t->model_match) bench_cancel(&bench);
    } else {
        int n = snprintf(out, 100, "BR %u\n", answers);
        if (kind == BENCH_MODE) {
            snprintf(out+n, 100-n, "BF %s\n", t->mode);
            /* If the aircraft reports an unexpected armed state or failsafe, stop. */
            if (!strpbrk(t->mode, "*!?") || !strcmp(t->mode, "!FS!")) bench_cancel(&bench);
        } else if (kind == BENCH_STATUS) {
            snprintf(out+n, 100-n, "BS %u %lu\n", (unsigned)t->disable_count, (unsigned long)t->disable_flags);
        } else if (kind == BENCH_ATTITUDE) {
            snprintf(out+n, 100-n, "BI %d %d %d\n", (int)t->roll_rad1e4, (int)t->pitch_rad1e4, (int)t->yaw_rad1e4);
        } else if (kind == BENCH_BATTERY && t->from_msp) {
            snprintf(out+n, 100-n, "BV %u %u %d %u\n", t->cells, t->centivolts, t->centiamps, t->mah);
        } else if (kind == BENCH_BATTERY) {
            snprintf(out+n, 100-n, "BB %u %u %u %u\n", t->decivolts, t->deciamps, t->mah, t->percent);
        }
    }
    return true;
}

void tx_finish(void) {
    bench_cancel(&bench);
    memset(model, 0, sizeof(model));
    memset(hops, 0, sizeof(hops));
}

/* Portable, bounded bench state. No board commands, binding, calibration or
 * persistent configuration. Time is monotonic microseconds. */
#pragma once
#include "bench_telemetry.h"
#include "elrs_packet.h"
#include <string.h>
#include <stdio.h>

#define BENCH_USB_US        280000
#define BENCH_MODE_US       1600000
#define BENCH_ARM_US        2000000
#define BENCH_COOLDOWN_US   600000
#define BENCH_PRESS_US      700000
#define BENCH_PRESS_GAP_US  190000

typedef struct {
    uint16_t roll, pitch, yaw, throttle;
    bool horizon, arm;
} bench_controls_t;

static const bench_controls_t bench_idle = {1500, 1500, 1500, 1000, false, false};

typedef struct {
    bench_telemetry_t tlm;
    bench_controls_t request;
    unsigned sequence;
    int64_t last_usb, hold_since, arm_since, cooldown_until, neutral_since;
    int64_t await_disarm_since;
    const char *refused;
    bool holding, armed_request, arm_confirmed, stopped, had_link;
} bench_state_t;

static bool bench_centered(bench_controls_t c) {
    return c.roll == 1500 && c.pitch == 1500 && c.yaw == 1500 && c.throttle == 1000 && !c.horizon;
}

static bool bench_live(const bench_telemetry_t *t, int64_t now) {
    return t->model_match && t->links >= 2 && t->lq > 0 && t->link_at > 0 && now >= t->link_at &&
           now - t->link_at < BENCH_LINK_US && t->response_at > 0 &&
           now >= t->response_at && now - t->response_at < BENCH_RESPONSE_US;
}

/* One set of checks serves both the radio and the human-readable hint. */
static const char *bench_gate(const bench_state_t *b, int64_t now) {
    const bench_telemetry_t *t = &b->tlm;
    if (b->stopped || !bench_live(t, now)) return "link";
    if (b->refused) return b->refused;
    if (b->await_disarm_since) return "disarm";
    if (t->lq < 60) return "link";
    if (now < b->cooldown_until) return "settle";
    if (!b->neutral_since || now - b->neutral_since < 300000) return "center";
    /* Once the FC reports armed, any reversal ends this press. */
    const bool mode_ok = (!b->arm_confirmed && !strcmp(t->mode, "ANGL*")) ||
                         (b->armed_request && !strcmp(t->mode, "ANGL"));
    if (!mode_ok || !t->mode_at || now < t->mode_at || now - t->mode_at >= BENCH_MODE_US ||
        (t->disable_flags && t->status_at >= t->mode_at))
        return "mode";
    if (t->batteries < 2 || !t->power_profile || t->battery_at <= 0 || now < t->battery_at ||
        now - t->battery_at >= BENCH_BATTERY_US) return "power";
    return NULL;
}

static inline bool bench_ready(const bench_state_t *b, int64_t now) {
    return !bench_gate(b, now);
}

/* Only while idle. Preserve both halves of the same request across retries.
 * A recent blocked report can prompt a diagnostic if power is already known. */
static bool bench_query(bench_state_t *b, int64_t now) {
    bench_telemetry_t *t = &b->tlm;
    if (b->stopped || b->holding || !bench_centered(b->request) ||
        !bench_live(t, now) || t->links < 4 || now < t->query_after) return false;
    if (t->request_waiting || t->request_final) return true;
    const bool recent_power = t->battery_at > 0 && now - t->battery_at <= 1500000;
    t->query_status = recent_power && t->mode_at > 0 && now - t->mode_at < BENCH_MODE_US &&
                      !strcmp(t->mode, "ANGL!") && (!t->status_at || now - t->status_at >= 1500000);
    return t->query_status || !recent_power || t->from_msp;
}

/* Refusals and releases cut AUX1 immediately. Keep a healthy link in neutral
 * until the user has released the button and the FC reports disarmed again.
 * A held or repeated rejected request can never start another attempt. */
static void bench_release(bench_state_t *b, int64_t now, const char *reason) {
    if (b->armed_request) {
        b->await_disarm_since = now;
        b->cooldown_until = now + BENCH_COOLDOWN_US;
    }
    b->holding = b->armed_request = b->arm_confirmed = false;
    b->hold_since = b->arm_since = 0;
    b->refused = reason;
    b->request = bench_idle;
}

static void bench_cancel(bench_state_t *b) {
    b->request = bench_idle;
    b->holding = b->armed_request = false;
    b->stopped = true;
}

/* Called before every RF slot. USB expiry, RF loss, failsafe or pressing
 * the physical stop always end the session, independently of the browser. */
static void bench_watch(bench_state_t *b, int64_t now, bool stop) {
    if (bench_live(&b->tlm, now)) b->had_link = true;
    if (stop || now < b->last_usb || now - b->last_usb >= BENCH_USB_US ||
        (b->had_link && !bench_live(&b->tlm, now)) || !strcmp(b->tlm.mode, "!FS!")) {
        bench_cancel(b);
        return;
    }
    if (b->await_disarm_since && b->tlm.mode_at > b->await_disarm_since &&
        b->tlm.mode_at <= now && now - b->tlm.mode_at < BENCH_MODE_US &&
        (!strcmp(b->tlm.mode,"ANGL*") || !strcmp(b->tlm.mode,"ANGL!") || !strcmp(b->tlm.mode,"ANGL?")))
        b->await_disarm_since = 0;
    if (b->armed_request && !strcmp(b->tlm.mode, "ANGL")) b->arm_confirmed = true;
    if (!b->holding) return;
    const char *reason = bench_gate(b, now);
    if (now - b->last_usb >= BENCH_PRESS_GAP_US) reason = "slow";
    if (b->armed_request && now - b->arm_since >= BENCH_ARM_US) reason = "limit";
    if (reason) bench_release(b, now, reason);
}

static bool bench_input(bench_state_t *b, unsigned seq, bench_controls_t c, int64_t now) {
    if (b->stopped || now < b->last_usb || now - b->last_usb >= BENCH_USB_US ||
        seq != b->sequence+1 || seq > 99999 ||
        c.roll < 1300 || c.roll > 1700 || c.pitch < 1300 || c.pitch > 1700 ||
        c.yaw < 1300 || c.yaw > 1700 || c.throttle < 1000 || c.throttle > 1193 ||
        (!bench_centered(c) && (!bench_live(&b->tlm, now) || seq == 1 || b->holding || b->refused ||
                                b->await_disarm_since || now < b->cooldown_until)) ||
        (c.arm && (seq == 1 || !bench_centered(c) || !bench_live(&b->tlm, now)))) {
        bench_cancel(b);
        return false;
    }
    if (c.arm) {
        const char *reason = bench_gate(b, now);
        if (b->holding && now - b->last_usb >= BENCH_PRESS_GAP_US) reason = "slow";
        if (b->armed_request && now - b->arm_since >= BENCH_ARM_US) reason = "limit";
        if (reason) {
            bench_release(b, now, reason);
        } else if (!b->holding) {
            b->hold_since = now;
            b->holding = true;
        } else if (!b->armed_request && now - b->hold_since >= BENCH_PRESS_US) {
            /* Only a fresh, sequential command can transition to active. */
            b->arm_since = now;
            b->armed_request = true;
        }
    } else if (b->holding || b->refused) {
        bench_release(b, now, NULL);
    }
    if (!bench_centered(c)) b->neutral_since = 0;
    else if (!b->neutral_since) b->neutral_since = now;
    b->sequence = seq;
    b->last_usb = now;
    c.arm = b->armed_request;
    b->request = c;
    return true;
}

/* B2 00001 1500 1500 1500 1000 0 0. Only canonical, complete lines. */
static bool bench_line(bench_state_t *b, const char *line, int64_t now) {
    static const uint8_t digits[] = {5,4,4,4,4,1,1};
    unsigned v[7] = {0};
    if (*line++ != 'B' || *line++ != '2') goto invalid;
    for (unsigned i = 0; i < 7; i++) {
        if (*line++ != ' ') goto invalid;
        for (unsigned j = 0; j < digits[i]; j++) {
            if (*line < '0' || *line > '9') goto invalid;
            v[i] = 10 * v[i] + (unsigned)(*line++ - '0');
        }
    }
    if (*line || v[5] > 1 || v[6] > 1) goto invalid;
    return bench_input(b, v[0], (bench_controls_t){v[1],v[2],v[3],v[4],v[5],v[6]}, now);
invalid:
    bench_cancel(b);
    return false;
}

static inline void bench_ack(const bench_state_t *b, int64_t now, char line[64]) {
    const char *gate = bench_gate(b, now);
    unsigned held_ms = b->holding ? (unsigned)((now - b->hold_since)/1000) : 0;
    snprintf(line, 64, "BA2 %u %u %u %u %s %u\n", b->sequence,
             (unsigned)bench_live(&b->tlm, now), (unsigned)b->holding,
             (unsigned)b->armed_request, gate ? gate : "ready", held_ms);
}

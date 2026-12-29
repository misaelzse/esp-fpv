/* The rules of DRIVE65, a session in which the app works like a remote control: arm is a switch that stays where it is put,
 * and the sticks are free while the drone is armed. The state, the commands and the checks before arming are those of
 * bench_protocol.h. Portable. */
#pragma once
#include "bench_protocol.h"

#define DRIVE_ASK_US      300000  /* of commands that ask to arm, before the arm channel goes up */
#define DRIVE_CONFIRM_US  2000000 /* from there to a report of an armed drone */
/* 15 turns of the drone to answer. With one packet in five lost in each direction, five turns in a row, or the three link
 * reports in a row after which BENCH65 ends, stay away twice a minute, and eleven turns not once in ten hours. */
#define DRIVE_SILENCE_US  1000000
#define DRIVE_REPORT_US   300000  /* so long after a change, a mode can still arrive that the drone had before */
#define DRIVE_STATUS_US   4000000 /* between two questions for the temperature of the drone */
#define DRIVE_FLIGHT_US   8000000 /* the same while it is armed. An answer takes the place of half a second of telemetry */
#define DRIVE_LAST_NUMBER 99999   /* 1 follows, after 66 minutes with a command every 40 ms */

/* The highest throttle in "DRIVE65 1700", or 0 if it is not a number from 1100 to 2000. */
static unsigned drive_limit(const char *line) {
    static const char name[] = "DRIVE65 ";
    unsigned limit;
    if (strncmp(line, name, sizeof(name) - 1)) return 0;
    line += sizeof(name) - 1;
    return bench_digits(&line, 4, &limit) && !*line && limit >= 1100 && limit <= 2000 ? limit : 0;
}

static bool drive_is_stick(unsigned us) { return us >= 1000 && us <= 2000; }
static bool drive_in_range(const bench_state_t *b, bench_controls_t c) {
    return drive_is_stick(c.roll) && drive_is_stick(c.pitch) && drive_is_stick(c.yaw) && c.throttle >= 1000 &&
           c.throttle <= b->highest_throttle;
}

/* Betaflight ends the mode of a disarmed drone with a mark: * ready, ! blocked, ? waiting for GPS. An armed one reports
 * ANGL, HOR, ACRO, AIR or another mode without it. */
static bool drive_disarmed(const bench_telemetry_t *t) {
    const size_t length = strlen(t->mode);
    return length && strchr("*!?", t->mode[length - 1]);
}
/* Whether the drone still answers. It counts from the second report of its link on. */
static bool drive_linked(const bench_state_t *b, int64_t now) {
    const bench_telemetry_t *t = &b->tlm;
    return b->had_link && t->model_match && t->lq && now - t->response_at < DRIVE_SILENCE_US;
}
/* What the last reports of the drone change. */
static void drive_hear(bench_state_t *b, int64_t now) {
    if (bench_live(&b->tlm, now)) b->had_link = true;
    if (b->armed_request && bench_mode_is(b->tlm.mode, "")) b->arm_confirmed = true;
    if (b->tlm.mode_at - b->await_disarm_since >= DRIVE_REPORT_US && drive_disarmed(&b->tlm)) b->await_disarm_since = 0;
}

/* What stands against asking to arm, or against staying armed. The switch arms in every mode, and the mode may change.
 * Low battery, a weak link or late reports do not disarm. */
static const char *drive_objection(const bench_state_t *b, int64_t now) {
    if (b->arm_confirmed) return drive_disarmed(&b->tlm) ? "disarm" : NULL;
    if (b->armed_request) {
        if (!b->neutral_since) return "center";
        if (!bench_mode_is(b->tlm.mode, "*")) return "mode";
        return now - b->arm_since >= DRIVE_CONFIRM_US ? "limit" : NULL;
    }
    return bench_gate_for(b, now, bench_mode_is(b->tlm.mode, "*"));
}

static void drive_lower(bench_state_t *b, int64_t now) {
    if (b->armed_request) b->await_disarm_since = now;
    b->holding = b->armed_request = b->arm_confirmed = b->request.arm = false;
    b->throttle_cut = true;
    b->request.throttle = bench_idle.throttle;
}
/* The first reason stays until the app lowers its switch. */
static void drive_refuse(bench_state_t *b, int64_t now, const char *reason) {
    drive_lower(b, now);
    if (!b->refused) b->refused = reason;
}
/* A pause of the app only counts before the arm channel goes up, and then the time of asking begins again. A browser pauses
 * without a fault of the person: its timer of 40 ms, 100 ms of garbage collection and 15 ms of listening on the board come
 * close to this limit. The radio repeats the last sticks every 4 ms meanwhile, and BENCH_USB_US ends the session. */
static void drive_switch_high(bench_state_t *b, int64_t now) {
    const char *reason = drive_objection(b, now);
    if (reason) {
        drive_refuse(b, now, reason);
    } else if (b->armed_request) {
        return;
    } else if (!b->holding || now - b->last_usb >= BENCH_PRESS_GAP_US) {
        b->holding = true;
        b->hold_since = now;
    } else if (now - b->hold_since >= DRIVE_ASK_US) {
        b->armed_request = true;
        b->arm_since = now;
    }
}
static void drive_switch_low(bench_state_t *b, int64_t now, unsigned throttle) {
    if (b->holding) drive_lower(b, now);
    b->refused = NULL;
    if (throttle == bench_idle.throttle) b->throttle_cut = false;
}

/* Called before every packet, like bench_watch. */
static void drive_watch(bench_state_t *b, int64_t now, bool stop) {
    drive_hear(b, now);
    if (bench_must_end(b, now, stop) || (b->had_link && !drive_linked(b, now))) {
        bench_cancel(b);
        return;
    }
    const char *reason = b->holding ? drive_objection(b, now) : NULL;
    if (reason) drive_refuse(b, now, reason);
}

/* With the arm channel low, only a drone that is known to be disarmed gets throttle. One that missed the last packets with
 * arm low, of this session or of the one before, is still armed. */
static bool drive_throttle_free(const bench_state_t *b) {
    return b->arm_confirmed || (!b->throttle_cut && !b->await_disarm_since && drive_disarmed(&b->tlm));
}

static bool drive_input(bench_state_t *b, unsigned seq, bench_controls_t c, int64_t now) {
    if (b->stopped || now < b->last_usb || now - b->last_usb >= BENCH_USB_US ||
        seq != b->sequence % DRIVE_LAST_NUMBER + 1 || !drive_in_range(b, c)) {
        bench_cancel(b);
        return false;
    }
    drive_hear(b, now);
    if (!bench_at_rest(c)) b->neutral_since = 0;
    else if (!b->neutral_since) b->neutral_since = now;
    if (c.arm) drive_switch_high(b, now);
    else drive_switch_low(b, now, c.throttle);
    b->sequence = seq;
    b->last_usb = now;
    c.arm = b->armed_request;
    if (!drive_throttle_free(b)) c.throttle = bench_idle.throttle;
    b->request = c;
    return true;
}
/* BX 0 2 0 0 0 1: AUX3 to AUX8. It moves switches and nothing else: only B2 keeps the session alive. */
static bool drive_switches(bench_state_t *b, const char *line) {
    uint8_t aux[sizeof(b->aux)];
    if (*line++ != 'B' || *line++ != 'X') return false;
    for (unsigned i = 0; i < sizeof(aux); i++) {
        unsigned position;
        if (*line++ != ' ' || !bench_digits(&line, 1, &position) || position > 2) return false;
        aux[i] = (uint8_t)position;
    }
    if (*line) return false;
    memcpy(b->aux, aux, sizeof(aux));
    return true;
}
/* Returns whether the line gets an answer. */
static bool drive_line(bench_state_t *b, const char *line, int64_t now) {
    unsigned seq;
    bench_controls_t c;
    if (drive_switches(b, line)) return false;
    if (bench_parse(line, &seq, &c)) return drive_input(b, seq, c, now);
    bench_cancel(b);
    return false;
}

/* "ready" while the drone has not confirmed yet, "armed" from then on, which is when the sticks are free. */
static void drive_ack(const bench_state_t *b, int64_t now, char line[64]) {
    bench_answer(b, drive_linked(b, now), b->arm_confirmed ? "armed" : drive_objection(b, now), now, line);
}

/* Besides the questions of bench_query, one for the status from time to time, also in flight. None while the drone is about
 * to arm or to disarm: its next reports of the mode count then. */
static bool drive_query(bench_state_t *b, int64_t now) {
    bench_telemetry_t *t = &b->tlm;
    if (bench_query(b, now)) return true;
    if (b->stopped || b->holding != b->arm_confirmed || b->await_disarm_since || !drive_linked(b, now) || t->links < 4 ||
        now < t->query_after)
        return false;
    if (t->request_waiting || t->request_final) return true;
    if (t->status_at && now - t->status_at < (b->arm_confirmed ? DRIVE_FLIGHT_US : DRIVE_STATUS_US)) return false;
    t->query_status = true;
    return true;
}

static void drive_sticks(const bench_state_t *b, const uint8_t uid[4], uint8_t counter, uint8_t data[LORA_BYTES]) {
    const bench_controls_t *c = &b->request;
    const uint16_t sticks[4] = {elrs_stick(c->roll), elrs_stick(c->pitch), elrs_stick(c->throttle), elrs_stick(c->yaw)};
    uint8_t switches[ELRS_SWITCHES] = {c->mode};
    if (!b->stopped) memcpy(switches + 1, b->aux, sizeof(b->aux));
    elrs_drive_sticks(uid, counter, sticks, b->armed_request, switches, b->tlm.confirm, data);
}

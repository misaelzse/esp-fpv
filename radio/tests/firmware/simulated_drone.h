/* A drone for whole control sessions: the receiver of ExpressLRS 3.x, which repeats each piece of telemetry until the
 * transmitter confirms it, and the arm switch and flight modes of Betaflight. Follows rx_main.cpp and stubborn_sender.cpp of
 * ExpressLRS 3.5.5, and rc_controls.c, core.c and telemetry/crsf.c of Betaflight. */
#pragma once
#include <assert.h>
#include "bench_telemetry.h"
#include "transmitter.h"

#define DRONE_LINK_EVERY 8   /* answers, 512 ms */
#define DRONE_WAIT       365 /* packets without a confirmation, until a frame begins again */
#define DRONE_LOW_US     1050 /* min_check: a higher throttle does not arm */

static struct {
    /* What the scenario decides. */
    double loss;     /* share of packets that get lost, in each direction */
    bool silent;     /* hears, but never answers */
    bool blocked;    /* something forbids arming, which a flight controller reports once it is asked to arm */
    bool stubborn;   /* does not arm, and does not say why */
    bool crashed;    /* disarms itself */
    bool failsafe;
    bool hides_battery; /* while it is armed */
    bool horizon_unmapped; /* flies in Acro with Airmode instead */

    /* Flight controller. */
    uint16_t channels[ELRS_CHANNELS];
    bool armed, switch_was_high, arming_refused;
    unsigned heard, arm_count;

    /* Telemetry. */
    enum { DRONE_IDLE, DRONE_SENDING, DRONE_RESYNC } sender;
    uint8_t frame[40];
    unsigned size, piece, turn, answers, waited;
    bool confirm, expected;

    /* Questions from the transmitter, in two pieces. */
    bool half_question, question_confirm, status_due;
    unsigned questions;
} drone;

static void drone_begin(void) {
    memset(&drone, 0, sizeof(drone));
    drone.expected = true;
}

static const char *drone_mode(void) {
    static char mode[8];
    if (drone.failsafe) return "!FS!";
    const uint16_t aux2 = drone.channels[5];
    strcpy(mode, aux2 < 1300 ? "ANGL" : aux2 < 1700 && !drone.horizon_unmapped ? "HOR" : "AIR");
    if (!drone.armed) strcat(mode, drone.arming_refused ? "!" : "*");
    return mode;
}

/* The reply of Betaflight 4.5 to MSP_STATUS: 47 degrees and a load of 23 %. */
static const uint8_t drone_status[] = {0xc8, 31, 0x7b, 0xea, 0xc8, 0x30, 24, 101, 125, 0, 0, 0, 33, 0, 0, 0, 0, 0, 0, 23, 0, 0, 0, 0,
                                       30, 0, 0, 0, 0, 0, 47, 0, 0};
static void drone_question(const uint8_t data[8]) {
    const bool final = !data[1];
    if (final != drone.half_question) return; /* a piece that it has already */
    drone.half_question = !final;
    drone.question_confirm = !drone.question_confirm;
    if (final) drone.questions++;
    if (final && data[4] == 101) drone.status_due = true;
}

/* Attitude, battery and mode in turn. A frame says what is true when its first piece leaves. */
static void drone_make_frame(void) {
    const char *mode = drone_mode();
    uint8_t frames[3][20] = {{0xc8, 8, 0x1e, 0, 10, 0, 20, 0, 30}, {0xc8, 10, 8, 0, 38, 0, 17, 0, 0, 119, 80}, {0xc8, 0, 0x21}};
    frames[2][1] = (uint8_t)(strlen(mode) + 3);
    memcpy(frames[2] + 3, mode, strlen(mode));
    if (drone.hides_battery && drone.armed) memcpy(frames[1], frames[0], sizeof(frames[0]));
    const uint8_t *frame = drone.status_due ? drone_status : frames[drone.turn++ % 3];
    drone.status_due = false;
    drone.size = frame[1] + 2u;
    memcpy(drone.frame, frame, drone.size);
    drone.frame[drone.size - 1] = bench_crc8(frame + 2, drone.size - 3);
    drone.piece = 0;
    drone.waited = 0;
    drone.sender = DRONE_SENDING;
}
/* For every packet with sticks. */
static void drone_confirm(bool value) {
    const bool confirmed = value == drone.expected;
    if (drone.sender == DRONE_IDLE) return;
    if (!confirmed && drone.sender != DRONE_RESYNC && ++drone.waited > DRONE_WAIT) {
        drone.expected = !value;
        drone.sender = DRONE_RESYNC;
    }
    if (!confirmed) return;
    drone.expected = !value;
    drone.waited = 0;
    if (drone.sender == DRONE_SENDING && 5 * ++drone.piece < drone.size) return;
    drone.sender = DRONE_IDLE;
}

static void drone_switches(void) {
    const bool high = drone.channels[4] > 1500;
    if (high && !drone.switch_was_high) {
        drone.arming_refused = drone.blocked;
        drone.armed = !drone.blocked && !drone.stubborn && !drone.crashed && drone.channels[2] < DRONE_LOW_US;
        drone.arm_count += drone.armed;
    }
    if (!high || drone.crashed) drone.armed = false;
    if (!high) drone.arming_refused = false;
    drone.switch_was_high = high;
}
/* A packet that was on the air, with the number that the transmitter gave it. */
static void drone_hears(const uint8_t data[8], unsigned number) {
    if (drand48() < drone.loss) return;
    assert(elrs_check(data, link_uid, 4) >= 0);
    drone.heard++;
    if ((data[0] & 3) == 1) drone_question(data);
    if (data[0] & 3) return;
    elrs_channels(data, (uint8_t)number, 16, false, drone.channels);
    if (((number & 7) + (number >> 3 & 1)) % 8 == 7) drone.confirm = data[6] >> 6 & 1;
    drone_switches();
    drone_confirm(drone.confirm);
}
/* Returns whether an answer reaches the board. */
static bool drone_answers(uint8_t data[8]) {
    drone_switches();
    if (drone.silent || !drone.heard) return false;
    memset(data, 0, 8);
    if (drone.sender == DRONE_IDLE) drone_make_frame();
    if (drone.answers++ % DRONE_LINK_EVERY == 0) {
        const uint8_t link[] = {3, 1, 52, 128, (uint8_t)(lrint(100 * (1 - drone.loss)) | drone.question_confirm << 7), 4};
        memcpy(data, link, sizeof(link));
    } else {
        const unsigned at = 5 * drone.piece, index = at + 5 >= drone.size ? 0 : drone.piece + 1;
        data[0] = 3;
        data[1] = (uint8_t)(2 | (drone.sender == DRONE_RESYNC ? 63 : index) << 2);
        if (drone.sender == DRONE_SENDING) memcpy(data + 2, drone.frame + at, 5);
    }
    finish_packet(data, 0);
    return drand48() >= drone.loss;
}

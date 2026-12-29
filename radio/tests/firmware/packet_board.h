/* The simulated board without its analog parts, for hours of sessions: packets are taken where they leave the encoder, and an
 * answer of the drone goes in where the decoder would give it. The rest is session_board.h. */
#pragma once
#include "session_board.h"
#include "lora_send.h"

#define PLAN_US          300
#define ANSWER_OFFSET_US (-151) /* from the slot to the answer */
#define ANSWER_WINDOW_US 39     /* half a symbol: how well lora_receive has to know the time */

static void (*packet_leaves)(const uint8_t data[LORA_BYTES], int64_t start_us);
static bool (*drone_answer)(uint8_t data[LORA_BYTES]);

static uint8_t encoded[LORA_BYTES], answered[LORA_BYTES];
static bool has_answer;
static int64_t first_packet_us, recorded_us;

static void take_packet(const uint8_t data[LORA_BYTES], lora_plan_t *plan) {
    (void)plan;
    memcpy(encoded, data, LORA_BYTES);
    pass_us(PLAN_US);
}
static bool send_taken(const lora_plan_t *plan, bool mirror, unsigned channel, int64_t when_us, int64_t latest_us) {
    (void)plan, (void)mirror;
    if (now_us() > latest_us) return false;
    if (now_us() < when_us) cycles = (uint64_t)when_us * CPU_MHZ;
    assert(tuned == (int)channel && now_us() >= locked_us && capacitor == right_capacitor);
    if (!first_packet_us) first_packet_us = now_us();
    packet_leaves(encoded, now_us());
    pass_us(LORA_TX_US);
    return true;
}
static unsigned record_answer(uint32_t when, long_result_t *r) {
    const int32_t wait_us = (int32_t)(when - (uint32_t)now_us());
    if (wait_us > 0) pass_us((unsigned)wait_us);
    has_answer = drone_answer(answered);
    recorded_us = now_us();
    *r = (long_result_t){.start_us = recorded_us};
    pass_us(RECORD_US + DECODE_US);
    return RECORDING;
}
static unsigned skip_filter(const iq_piece_t *pieces, unsigned count, bool mirror, iq16_t *out, unsigned *peak) {
    (void)pieces, (void)count, (void)mirror, (void)out;
    *peak = 1;
    return 0;
}
static int32_t answer_start(void) {
    const int64_t slot = (recorded_us - first_packet_us + 2000) / 4000;
    return (int32_t)(first_packet_us + 4000 * slot + ANSWER_OFFSET_US - recorded_us) * RX_TIME_ONE;
}
static bool find_answer(const iq16_t *samples, unsigned count, unsigned peak, int32_t *start) {
    (void)samples, (void)count, (void)peak;
    *start = answer_start();
    return has_answer;
}
static bool read_answer_at(const iq16_t *samples, unsigned count, unsigned peak, int32_t *start, lora_frame_t *frame) {
    (void)samples, (void)count, (void)peak;
    if (!has_answer || abs(*start - answer_start()) > ANSWER_WINDOW_US * RX_TIME_ONE) return false;
    *frame = (lora_frame_t){0};
    memcpy(frame->data, answered, LORA_BYTES);
    *start = answer_start();
    return true;
}

#define lora_plan      take_packet
#define tx_send        send_taken
#define hop_record     record_answer
#define channel_filter skip_filter
#define lora_find      find_answer
#define lora_receive   read_answer_at
#include "bench_radio.h"

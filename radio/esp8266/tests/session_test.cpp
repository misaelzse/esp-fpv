/* SPDX-License-Identifier: GPL-3.0-or-later
 * Whole sessions of the sketch on a simulated board, with a drone that answers. The decoder is the real one and costs the time
 * that it takes on the chip, so a session shows how many slots are lost while an answer is read. */
#include <assert.h>
#include <math.h>
#include <stdlib.h>
#include "elrs_packet.h"
extern "C" {
#include "transmitter.h"
}
#include "esp_fpv_tx.ino"

/* Instructions of one lora_peak in the code that the compiler of the ESP8266 makes, counted in an emulator. At one cycle for each
 * the chip cannot be faster. */
#define TRANSFORM_CYCLES 15536
#define QUIET __attribute__((no_instrument_function))

extern "C" QUIET void __cyg_profile_func_enter(void *function, void *) {
    if (function == (void *)lora_fft) board_cycles += TRANSFORM_CYCLES;
}
extern "C" QUIET void __cyg_profile_func_exit(void *, void *) {}

static double answer_db; /* signal over noise in the 812.5 kHz of the channel */
static unsigned answers_sent;

static double gauss() { return sqrt(-2 * log(1 - drand48())) * cos(TWO_PI * drand48()); }

/* The drone answers in every listening slot, some 150 us before the slot begins, which is 250 us before the recording. */
static void drone_answers(uint32_t *out, int count, uint32_t) {
    const uint8_t link[] = {3, 1, 52, 128, 100, 4};
    uint8_t data[8] = {0};
    unsigned symbols[DATA_SYMBOLS_TX];
    memcpy(data, link, sizeof(link));
    finish_packet(data, 0);
    lora_symbols(data, symbols);
    const double begin_us = -250 + 40 * drand48(), noise = 118 * sqrt(pow(10, -answer_db / 10) * SAMPLES_A_US / .8125 / 2);
    double phase = TWO_PI * drand48();
    for (int i = 0; i < count; i++) {
        const double t = (i / SAMPLES_A_US - begin_us) / SYMBOL_US;
        double re = 0, im = 0;
        if (t < SYMBOLS) {
            phase += TWO_PI * chirp(t, symbols) * .8125 / SAMPLES_A_US;
            const double angle = link_uid[3] & 1 ? phase : -phase;
            re = 118 * cos(angle);
            im = 118 * sin(angle);
        }
        const int a = (int)lrint(re + noise * gauss()), b = (int)lrint(im + noise * gauss());
        out[i] = (uint32_t)a << 16 | ((uint32_t)b & 65535u);
    }
    answers_sent++;
}

static void begin_session() {
    EEPROM.bytes[0] = 0xe3;
    memcpy(EEPROM.bytes + 1, link_uid, 4);
    record = drone_answers;
    radio_broken = false;
    answers_sent = 0;
    setup();
    Serial.input = "BENCH65\n";
    loop();
    assert(Serial.last == "BENCH65 READY 2");
}
/* Runs until the session ends or the time is over, with a line of neutral controls every 40 ms. Returns the seconds. */
static double run_session(double seconds, double pause_at = INFINITY, double break_at = INFINITY) {
    const uint64_t begin = board_cycles;
    uint64_t next = begin;
    unsigned number = 0;
    double now = 0;
    begin_session();
    for (; now < seconds && session; now = (double)(board_cycles - begin) / F_CPU) {
        if (board_cycles >= next) {
            char text[48];
            snprintf(text, sizeof(text), "B2 %05u 1500 1500 1500 1000 0 0\n", ++number);
            Serial.input += text;
            next = board_cycles + 40000 * CPU_MHZ;
        }
        if (now > pause_at) spend_us(20000), pause_at = INFINITY;
        if (now > break_at) radio_broken = true;
        loop();
        spend_us(5);
    }
    return now;
}

/* Now and then the decoder tries all three starts of an answer, also of a clear one, which takes more than four slots. */
static void reading_an_answer_never_ends_a_session() {
    answer_db = 20;
    const double lasted = run_session(60);
    assert(session && lasted >= 60);
    assert(replies > .95 * answers_sent);
    printf("OK ESP8266 session of 60 s: %u packets sent, %u lost while %u answers were read\n", sent, misses, captures);
    finishSession();
}
static void a_stalled_board_ends_the_session() {
    answer_db = 20;
    assert(run_session(5, 2) < 2.1 && !session);
}
static void a_broken_radio_ends_the_session() {
    answer_db = 20;
    assert(run_session(5, INFINITY, 2) < 2.1 && !session);
}

int main() {
    srand48(1); /* the same noise on every system */
    for (unsigned direction = 0; direction < 2; direction++) {
        link_uid[3] ^= 1;
        reading_an_answer_never_ends_a_session();
    }
    a_stalled_board_ends_the_session();
    a_broken_radio_ends_the_session();
}

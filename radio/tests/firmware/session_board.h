/* Stands in for the parts of the board that a control session uses: synthesizer, recordings, button and USB. */
#pragma once
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "lora_track.h"
#include "tone_generator.h"
#include "transmitter.h"

/* The names and values of hop_capture.h, long_capture.h and elrs_receiver.h. */
#define HOP_SETTLE_US 250
#define LONG_PAIRS    16384u
#define LONG_LOWER    lower_bank
#define LONG_UPPER    upper_bank
#define RX_TIME_ONE   512
#define RX_LISTEN_US  1359
#define RX_CENTER_MHZ 2440u
#define RX_FIRST_MHZ  2396u

#define LOWER_END     15803u
#define UPPER_END     15605u
#define RECORDING     (LONG_PAIRS + UPPER_END)
#define RECORD_US     2060
#define DECODE_US     7000 /* filter and decoder */
#define TUNE_US       890
#define LOCK_US       200  /* after new values for the synthesizer */
#define PREPARE_US    23000

typedef struct {
    unsigned lower_end, upper_start, upper_end;
    bool timeout;
    int64_t start_us;
} long_result_t;
typedef struct {
    unsigned head, tail;
} elrs_rx_t;
typedef enum { GAIN_AUTO, GAIN_MANUAL } burst_gain_mode_t;
enum { BURST_SERIAL_UART, BURST_SERIAL_USB };
#define PAIR_BUTTON         9
#define MALLOC_CAP_INTERNAL 0
#define MALLOC_CAP_8BIT     0
#define heap_caps_calloc(count, size, capabilities) calloc(count, size)
#define heap_caps_free                              free

static uint32_t lower_bank[LONG_PAIRS], upper_bank[LONG_PAIRS];
static elrs_rx_t elrs_rx;
static burst_gain_mode_t gain_mode;
static unsigned gain_code, frequency_mhz;
static bool rx_ready, watchdog_on;
static int64_t fed_us;

static void pass_us(unsigned us) { cycles += (uint64_t)us * CPU_MHZ; }
static void vTaskDelay(unsigned ticks) { pass_us(1000 * ticks); }

/* Synthesizer. Its divider holds the channel, and each channel needs a capacitor code of its own, which drifts. */
static int tuned = -1;
static unsigned capacitor, right_capacitor, drift, searches;
static int64_t locked_us;

static void tune_to(int channel) {
    tuned = channel;
    right_capacitor = 100 + (unsigned)channel + drift;
}
static void prepare_rx(void) {
    pass_us(PREPARE_US);
    rx_ready = true;
}
static void lo_move(unsigned mhz, int khz) {
    assert(khz == 465 && rx_ready);
    tune_to((int)(mhz - RX_FIRST_MHZ));
    capacitor = right_capacitor;
    pass_us(TUNE_US);
    locked_us = now_us();
}
static void rfpll_set_freq(unsigned mhz, unsigned crystal, int offset_khz, uint8_t divider[3]) {
    (void)crystal;
    assert(offset_khz == 465 && (int)(mhz - RX_FIRST_MHZ) == tuned);
    divider[0] = (uint8_t)tuned;
    searches++;
}
static unsigned rom2_read_pll_cap(void) { return capacitor; }
static void write_rfpll_sdm(const uint8_t divider[3]) {
    tune_to(divider[0]);
    locked_us = now_us() + LOCK_US;
}
static void rom2_write_pll_cap(unsigned code) { capacitor = code; }
static unsigned rom1_chip_i2c_readReg(unsigned block, unsigned host, unsigned at) {
    assert(block == 0x62 && host == 1 && at == 12);
    return capacitor == right_capacitor && now_us() >= locked_us ? 0 : 1u << 2;
}

/* Recordings. The scenario adds the answer of the drone. */
static void (*add_answer)(double *re, double *im, double begin_us);
static unsigned hop_record(uint32_t when, long_result_t *r) {
    static double re[RECORDING], im[RECORDING];
    assert(!path_open);
    if ((int64_t)when > now_us()) cycles = (uint64_t)when * CPU_MHZ;
    memset(re, 0, sizeof(re));
    memset(im, 0, sizeof(im));
    if (add_answer) add_answer(re, im, (double)now_us());
    for (unsigned i = 0; i < RECORDING; i++) {
        uint32_t *bank = i < LOWER_END ? lower_bank : upper_bank;
        bank[i % LONG_PAIRS] = ((uint32_t)lrint(re[i]) & 1023) | ((uint32_t)-lrint(im[i]) & 1023) << 10;
    }
    *r = (long_result_t){.lower_end = LOWER_END, .upper_start = LOWER_END, .upper_end = UPPER_END, .start_us = now_us()};
    pass_us(RECORD_US + DECODE_US);
    return RECORDING;
}

/* Button, watchdog and USB. A pulled cable looks like a host that sends nothing. */
static bool button_pressed;
static int serial_port = BURST_SERIAL_USB; /* where the last line came from */
static int (*host_sends)(char *line, size_t size); /* 1 with a line, 0 without one, -1 for one that is too long */
static char output[1 << 17];
static size_t output_size;

static void pair_button_begin(void) {}
static int gpio_get_level(int pin) {
    assert(pin == PAIR_BUTTON);
    return !button_pressed;
}
static void rx_watchdog(elrs_rx_t *rx, bool on) {
    (void)rx;
    watchdog_on = on;
    fed_us = now_us();
}
static void rx_feed(elrs_rx_t *rx) {
    (void)rx;
    assert(watchdog_on && now_us() - fed_us < 100000);
    fed_us = now_us();
}
static void reply(const char *text) {
    assert(output_size + strlen(text) < sizeof(output));
    strcpy(output + output_size, text);
    output_size += strlen(text);
}
static void rx_send(elrs_rx_t *rx, const char *text) {
    (void)rx;
    reply(text);
}
static void rx_pump(elrs_rx_t *rx) { (void)rx; }
static int burst_serial_port(void) { return serial_port; }
static int burst_serial_poll_line(char *line, size_t size) { return host_sends(line, size); }

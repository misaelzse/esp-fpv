/* Raw samples and tuning of the ESP8266's Wi-Fi receiver.
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 * From firmware-esp8266.ino of https://github.com/villimikko/esp32-s3-elrs-receiver. The estimator registers, tuning and gain
 * calls come from https://github.com/kaboom748/ESP-AnalogRadio (GPL-3.0) and
 * https://github.com/SP8ESA/ESP8266_2.4GHz_SSB_TRX (MIT, see NOTICE). */
#pragma once

extern "C" {
#include "user_interface.h"
void set_rf_freq_offset(int xtal, int mhz, int offset_khz);
extern uint8_t chip6_phy_init_ctrl[];
}

#define ESTIMATOR_CONTROL 0x6000057Cu
#define ESTIMATOR_SUM_I   0x600005DCu
#define ESTIMATOR_SUM_Q   0x600005E0u
#define ESTIMATOR_DONE    0x80000000u
#define REGISTER(address) (*(volatile uint32_t *)(address))

static uint32_t *samples;
static uint32_t estimator;

static inline __attribute__((always_inline)) uint32_t cycles() {
    uint32_t count;
    asm volatile("rsr %0, ccount" : "=a"(count));
    return count;
}

static void sampler_window(int length) {
    REGISTER(ESTIMATOR_CONTROL) |= 1u;
    estimator = (REGISTER(ESTIMATOR_CONTROL) & 0x7FFA0001u) | ((uint32_t)(length - 1) << 2) | 1u;
    REGISTER(ESTIMATOR_CONTROL) = estimator;
}
static void sampler_stop() {
    REGISTER(ESTIMATOR_CONTROL) &= 0x7FFA0000u;
}

/* The length of this loop sets the sample rate: 128 cycles, 1.25 MS/s. It is kept as its author wrote it, unused options included,
 * because any change alters the rate. noipa keeps the compiler from making a faster copy for constant arguments.
 * sampler_cycles_x100 measures it before every run. */
static uint32_t late, worst, timeouts, first_cycle, start_cycle;
static __attribute__((noipa)) uint32_t IRAM_ATTR sampler_loop(int n, uint32_t period, int shift) {
    uint32_t *p = samples, *e = samples + n; late = worst = timeouts = 0;
    uint32_t t0 = start_cycle ? start_cycle : cycles() + 200, next = t0; first_cycle = t0; start_cycle = 0;
    while ((int32_t)(cycles() - t0) < 0) {}
    while (p < e) {
        if (period) {
            uint32_t d; while ((int32_t)(d = cycles() - next) < 0) {}
            if (d > worst) worst = d;
            if (d > 16) late++;
            next += period;
        }
        REGISTER(ESTIMATOR_CONTROL) = estimator | 2u;
        int g = 40; while (!(REGISTER(ESTIMATOR_CONTROL) & ESTIMATOR_DONE) && --g) {}
        if (!g) timeouts++;
        int32_t i = (int32_t)REGISTER(ESTIMATOR_SUM_I), q = (int32_t)REGISTER(ESTIMATOR_SUM_Q);
        REGISTER(ESTIMATOR_CONTROL) = estimator;
        *p++ = ((uint32_t)(i >> shift) << 16) | ((uint32_t)(q >> shift) & 0xffffu);
    }
    return cycles() - t0;
}
/* Fills `samples` from cycle count `start`, or at once if it is 0. Returns the cycle count of the first sample. */
static uint32_t sampler_record(int count, uint32_t start) {
    start_cycle = start;
    sampler_loop(count, 0, 5);
    return first_cycle;
}
static uint32_t sampler_cycles_x100() {
    enum { COUNT = 4000 };
    sampler_window(8);
    const uint32_t state = xt_rsil(15), spent = sampler_loop(COUNT, 0, 5);
    xt_wsr_ps(state);
    return spent / (COUNT / 100);
}

/* Wait until |I| + |Q|, a mean over 8 windows without the constant offset, passes the threshold. */
static int32_t loudest; /* mean since it was last cleared, on the scale of the threshold */
static bool IRAM_ATTR sampler_wait(int threshold, uint32_t limit) {
    int32_t offset_i = 0, offset_q = 0;
    const uint32_t begin = cycles();
    for (int round = 0; cycles() - begin < limit; round++) {
        int32_t sum = 0;
        for (int k = 0; k < 8; k++) {
            REGISTER(ESTIMATOR_CONTROL) = estimator | 2u;
            int guard = 40;
            while (!(REGISTER(ESTIMATOR_CONTROL) & ESTIMATOR_DONE) && --guard) {}
            int32_t i = (int32_t)REGISTER(ESTIMATOR_SUM_I) >> 7, q = (int32_t)REGISTER(ESTIMATOR_SUM_Q) >> 7;
            REGISTER(ESTIMATOR_CONTROL) = estimator;
            offset_i += ((i << 8) - offset_i) >> 9;
            offset_q += ((q << 8) - offset_q) >> 9;
            i -= offset_i >> 8;
            q -= offset_q >> 8;
            sum += (i < 0 ? -i : i) + (q < 0 ? -q : q);
        }
        if (round < 400) continue; /* until the offsets have settled */
        if (sum >> 3 > loudest) loudest = sum >> 3;
        if (sum >> 3 > threshold) return true;
    }
    return false;
}

/* Channel n of ExpressLRS is at 2400.4 + n MHz. */
static void sampler_tune(int channel) {
    set_rf_freq_offset(chip6_phy_init_ctrl[1], 2400 + channel, 410);
}

static void sampler_gain(int rf, int vga) {
    static const uint8_t steps[] = {0, 0x40, 0x60, 0x70, 0x78, 0x7c, 0x7f};
    const auto debug_mode = (void (*)())0x4000737cu;
    const auto read = (uint32_t (*)(uint32_t, uint32_t))0x400074d8u;
    const auto write = (void (*)(uint32_t, uint32_t, uint32_t))0x4000747cu;
    debug_mode();
    write(3, 1, steps[rf]);
    write(3, 2, (read(3, 2) & 0x1c7u) | ((uint32_t)vga << 3));
}
/* Right before listening, because the Wi-Fi library changes the gain. */
static void sampler_prepare(int rf, int vga) {
    wifi_set_channel(7);
    delay(40);
    set_rf_freq_offset(chip6_phy_init_ctrl[1], 2442, -1638);
    sampler_gain(rf, vga);
}

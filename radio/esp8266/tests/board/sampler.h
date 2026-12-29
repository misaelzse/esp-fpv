/* SPDX-License-Identifier: GPL-3.0-or-later
 * Stands in for the sampler. The scenario decides which answer lies in a recording. */
#pragma once
#define SAMPLES_A_US 1.25

static uint32_t *samples, timeouts;
static void (*record)(uint32_t *out, int count, uint32_t start);

static uint32_t cycles() { return (uint32_t)(board_cycles += 8); }
static void sampler_window(int) {}
static void sampler_stop() {}
static void sampler_tune(int) {}
static void sampler_prepare(int, int) {}
static uint32_t sampler_cycles_x100() { return 12800; }
static uint32_t sampler_record(int count, uint32_t start) {
    board_cycles += start - (uint32_t)board_cycles;
    record(samples, count, start);
    spend_us(count / SAMPLES_A_US);
    return start;
}

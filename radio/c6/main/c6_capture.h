/* SPDX-License-Identifier: GPL-3.0-or-later
 * Receive-only C6 capture. C6 clock, SRAM mux and layout from ESP-SDR
 * main/common/ring_capture.c and main/targets/esp32c6/chip.h at the pinned revision.
 * Keep the two banks separate. Their stride is twice the size of a dump ring. */
#pragma once
#include "sdkconfig.h"
#if !CONFIG_IDF_TARGET_ESP32C6 || CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ != 160
#error "C6 monitor requires the C6 memory map and 160 MHz HP core"
#endif
#include "esp_cpu.h"
#include "esp_attr.h"
#include "esp_rom_sys.h"
#include "esp_timer.h"
#include "soc/soc.h"
#include "heap_memory_layout.h"
#include "rx_lo.h"
#include "rx_recalibration.h"
#include "ring_capture.h"

SOC_RESERVE_MEMORY_REGION(RING_BANK_BASE, RING_BANK_END, c6_monitor_dump);
_Static_assert(RING_BANKS == 2 && RING_PAIRS == 16384 && RING_BANK_STRIDE == 0x20000, "C6 dump RAM");
#define BANK0 ((uint32_t *) RING_BANK_BASE)
#define BANK1 ((uint32_t *) (RING_BANK_BASE + RING_BANK_STRIDE))
#define C6_MUX  0x60095004u
#define C6_CTRL 0x600a9004u
#define C6_IDX  0x600a9008u
#define C6_MARK 0xa5c33c5au
#define MARK_FROM 15400u
#define FIRST_END 15800u
#define SECOND_END 15600u
#define RING_LIMIT (RING_PAIRS - 1u)
#define CAPTURE_TIMEOUT (4000u * CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ)

extern void chip_v7_set_chan(unsigned, unsigned);
extern void phy_set_freq(unsigned, int);
extern void ram_stop_tx_tone(unsigned);
extern void pbus_workmode(void);
extern void rom_pbus_xpd_tx_off(void);
extern void ram_pbus_xpd_rx_on(unsigned);
extern void set_rxclk_en(unsigned);
extern void force_rx_gain(unsigned, unsigned, unsigned);

static void receive_mode(void) {
    pbus_workmode();
    rom_pbus_xpd_tx_off();
    ram_pbus_xpd_rx_on(1);
    set_rxclk_en(1);
    force_rx_gain(0, 0, 0);
}

static void calibrate_rx(void) {
    rx_lo_select(false);
    rx_recalibrate(2442);
    chip_v7_set_chan(2442, 0);
    ram_stop_tx_tone(1);
    receive_mode();
    esp_rom_delay_us(3000);
}

/* The portable channel filter expects the desired signal at LO + 4 MHz. */
static void tune_rx(unsigned channel) {
    phy_set_freq(2396u + channel, 400);
    receive_mode();
    esp_rom_delay_us(250);
}

typedef struct {
    int64_t start;
    unsigned split, end, elapsed, first, moved, stopped;
    bool timeout;
} capture_t;

static inline __attribute__((always_inline)) void select_bank(uint32_t mux) {
    REG_WRITE(C6_MUX, mux);
    __asm__ volatile("fence rw,rw" ::: "memory");
    (void) REG_READ(C6_MUX);
}

/* Bound the critical section even if the RF clock never starts. Keep
 * ownership changes and all ISR-masked work in internal instruction RAM. */
static void IRAM_ATTR run_capture(capture_t *c) {
    const unsigned irq = portSET_INTERRUPT_MASK_FROM_ISR();
    const uint32_t saved = REG_READ(C6_MUX), clear = saved & ~0x10f00u;
    const uint32_t ctrl = 0x24000u | (3u << 15); /* 80 / 5 = 16 MS/s */
    REG_WRITE(C6_CTRL, 0);
    REG_WRITE(0x600a9014u, (1u << 6) | (2u << 12) | (3u << 18));
    REG_WRITE(0x600a9804u, 0xffffffffu);
    REG_WRITE(0x600a9814u, 0x7ffffu);
    REG_WRITE(0x600a980cu, 0xffffffffu);
    REG_WRITE(C6_IDX, (REG_READ(C6_IDX) & ~0x00078000u) | (15u << 15));
    REG_WRITE(C6_CTRL, ctrl | (1u << 18));
    REG_WRITE(C6_CTRL, ctrl);
    select_bank(clear | (1u << 9));
    const uint32_t before = esp_cpu_get_cycle_count();
    REG_WRITE(C6_CTRL, ctrl | (1u << 31));
    c->start = esp_timer_get_time();
    unsigned at = REG_READ(C6_IDX) & RING_LIMIT;
    c->first = at;
    while (at < FIRST_END && esp_cpu_get_cycle_count() - before < CAPTURE_TIMEOUT)
        at = REG_READ(C6_IDX) & RING_LIMIT;
    select_bank(clear | (2u << 9));
    c->moved = at;
    bool wrapped = false;
    while (esp_cpu_get_cycle_count() - before < CAPTURE_TIMEOUT) {
        const unsigned next = REG_READ(C6_IDX) & RING_LIMIT;
        if (next < at) wrapped = true;
        at = next;
        if (wrapped && at >= SECOND_END) break;
    }
    REG_WRITE(C6_CTRL, 0);
    select_bank(saved);
    const unsigned cycles = esp_cpu_get_cycle_count() - before;
    portCLEAR_INTERRUPT_MASK_FROM_ISR(irq);
    c->stopped = at;
    c->timeout = !wrapped || cycles >= CAPTURE_TIMEOUT;
    c->elapsed = cycles / CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ;
}

static bool capture_window(int64_t when_us, capture_t *c) {
    for (unsigned i = MARK_FROM; i < RING_PAIRS; ++i) BANK0[i] = BANK1[i] = C6_MARK;
    if (when_us > esp_timer_get_time() + 30000) return false;
    while (esp_timer_get_time() < when_us) {}
    run_capture(c);
    if (c->timeout) return false;
    unsigned split = MARK_FROM, last = MARK_FROM;
    while (split < RING_PAIRS && BANK0[split] != C6_MARK) ++split;
    while (last < RING_PAIRS && BANK1[last] != C6_MARK) ++last;
    unsigned first = last;
    while (first < RING_PAIRS && BANK1[first] == C6_MARK) ++first;
    c->split = split;
    c->end = last;
    /* Discard any gap, overlap, wrap, stale data or wrong sample rate. */
    return split >= FIRST_END && split < RING_PAIRS && split == first &&
           last >= SECOND_END && last < split && c->elapsed >= 1960 && c->elapsed < 2070;
}

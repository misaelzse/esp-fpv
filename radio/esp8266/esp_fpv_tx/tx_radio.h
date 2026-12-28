// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from villimikko firmware-esp8266/reply.h, f4dd4d6. See NOTICE.villimikko.
// ESP8266EX at 160 MHz. One bounded 3.328 ms burst per eligible bench slot.
// No raw data, gain, tuning or carrier commands are exposed over the serial port.
#pragma once
#define RD(a) REGISTER(a)
#define WR(a,v) (REGISTER(a) = (v))
#define cyc cycles
extern "C" { void NmiTimSetFunc(void (*)(void)); void set_txdc_pbus(int gain, int8_t *dc, int apply); }
#define TONE1 0x600005B8u
#define TONE2 0x600005BCu
#define TONE3 0x600005C4u
#define PBUS_CMD 0x60000594u
#define PBUS_STAT 0x600005A0u
#define RX_CTRL 0x60009B08u
#define KMASK 0x3FFu
#define SCALE 0x3FC00u
#define GATE 0x40000u
static const uint8_t APWR = 191;                  // the weakest value; not a command
#include "tx_chirps.h"    // synthesizer 1.25 MHz below the channel; 128 steps per symbol, 1280/13 cycles each
static const int PATH_CYC = 32 * 160;             // the path is switched on this long before the first chirp
#define WM(a, v) do { WR(a, v); __asm__ volatile("memw" ::: "memory"); } while (0)
static uint8_t kup[UPD], kdn[UPD];

static int8_t dc[2];
static struct { unsigned scale_moved, scale_max, slow; int late; } T;
// ---- carrier off: normal end, error paths, and a non-maskable timer that works with interrupts disabled ----
static volatile uint32_t wd_fired, tone_word;     // tone_word carries the gate bit only in a real reply
static inline __attribute__((always_inline)) void gate_off() { WM(TONE1, RD(TONE1) & ~GATE); }
static void IRAM_ATTR txclk(int on) { ((void (*)(int))0x4000650Cu)(on); }
static void IRAM_ATTR wd_isr() { tone_word &= ~GATE; gate_off(); wd_fired++; T1I = 0; }
static void IRAM_ATTR wd_start(uint32_t us) { wd_fired = 0; T1C = 0; T1I = 0; TEIE |= TEIE1; ETS_FRC1_INTR_ENABLE(); T1L = us * 5; T1C = (1 << TCTE) | (TIM_DIV16 << TCPD) | (TIM_EDGE << TCIT) | (1 << TCAR); }
static void IRAM_ATTR wd_stop() { T1C = 0; TEIE &= ~TEIE1; T1I = 0; }
static inline __attribute__((always_inline)) uint16_t pb_rd(uint8_t sel, uint8_t bank) { return ((uint32_t (*)(uint32_t, uint32_t))0x400074D8u)(sel, bank) & 0x1ff; }
static bool IRAM_ATTR pb(uint8_t sel, uint8_t bank, uint16_t v) {
    WM(PBUS_CMD, (RD(PBUS_CMD) & 0xFFFF0001u) | (bank & 3u) << 14 | (v & 0x1ffu) << 5 | (sel & 7u) << 2 | 2u);
    const uint32_t t = cyc(); bool ok = true; while (RD(PBUS_STAT) & 0x80000000u) if (cyc() - t > 8000) { ok = false; break; }
    WM(PBUS_CMD, RD(PBUS_CMD) & ~2u); return ok;
}
static struct { uint32_t t1, t2, t3, pbc, rx; uint16_t p0, p2, p7, p1, p6, d0, d1; } sv;
static void IRAM_ATTR path_save() { sv.t1 = RD(TONE1) & ~GATE; sv.t2 = RD(TONE2) & ~GATE; sv.t3 = RD(TONE3) & ~GATE; sv.pbc = RD(PBUS_CMD); sv.rx = RD(RX_CTRL); sv.p0 = pb_rd(0, 1); sv.p2 = pb_rd(2, 1); sv.p7 = pb_rd(7, 1); sv.p1 = pb_rd(1, 1); sv.p6 = pb_rd(6, 1); sv.d0 = pb_rd(0, 2); sv.d1 = pb_rd(1, 2); }
static bool IRAM_ATTR path_on() {
    WM(RX_CTRL, RD(RX_CTRL) | 0x08000000u); WM(PBUS_CMD, RD(PBUS_CMD) | 1u); gate_off(); WM(TONE2, RD(TONE2) & ~GATE); WM(TONE3, RD(TONE3) & ~GATE);
    if (!pb(0, 1, 0) || pb_rd(0, 1) != 0) return false;                         // transmit gain 0, or nothing is sent
    if (!pb(0, 2, (uint16_t)dc[0]) || !pb(1, 2, (uint16_t)dc[1])) return false;
    if (!(pb(2, 1, 1) && pb(7, 1, 95) && pb(1, 1, 127) && pb(6, 1, 127)) || pb_rd(0, 1) != 0) return false;
    txclk(1); return true;
}
static void IRAM_ATTR path_off() {
    gate_off(); txclk(0); WM(PBUS_CMD, RD(PBUS_CMD) | 1u);
    pb(6, 1, sv.p6); pb(1, 1, sv.p1); pb(7, 1, sv.p7); pb(2, 1, sv.p2); pb(0, 1, sv.p0); pb(0, 2, sv.d0); pb(1, 2, sv.d1);
    WM(TONE1, sv.t1); WM(TONE2, sv.t2); WM(TONE3, sv.t3); WM(RX_CTRL, sv.rx); WM(PBUS_CMD, sv.pbc & ~2u);
}
static int IRAM_ATTR ana_rd(int reg) { return ((int (*)(int, int, int))0x40007268u)(98, 1, reg) & 0xff; }       // synthesizer registers
static int IRAM_ATTR scale_rd() { return ((int (*)(int, int, int))0x40007268u)(0x77, 0, 9) & 0xff; }         // where the ROM call puts APWR; 191 reads as 0x80
static bool IRAM_ATTR scale_set() {               // weakest setting, written and read back before every reply
    const uint32_t c = cyc(); T.scale_moved += scale_rd() != 0x80; ((uint8_t (*)(uint8_t))0x4000678Cu)(APWR); const bool ok = scale_rd() == 0x80;
    const uint32_t d = cyc() - c; if (d > T.scale_max) T.scale_max = d; return ok;
}
static bool IRAM_ATTR pll_ok() { return (ana_rd(7) & 0xD8) == 0xC0; }
// Bit 7 is the one libphy's wait_rfpll_cal_end() waits for. Bits 3 and 4 were set at 2100-2300 MHz, below the range (TXPLL); they were not set at 2700-2900.
static void tune_tx(int ch) { set_rf_freq_offset(chip6_phy_init_ctrl[1], 2400 + ch, 410 - 1280 + 142); }     // 1.25 MHz below, 0.139 correction
static void IRAM_ATTR play(uint32_t dl, uint32_t off, const uint8_t plan[43]) {
    uint32_t rem = 0; int w = 0;
    for (int n = 0; n < 43; n++) {
        const unsigned c = plan[n], len = c == 65 ? UPD / 4 : UPD, at = c >= 64 ? 0 : 2 * c; const uint8_t *k = c >= 64 ? kdn : kup;
        for (unsigned j = 0; j < len; j++) {
            const uint32_t v = k[(j + at) & (UPD - 1)]; int l; while ((l = (int32_t)(cyc() - dl)) < 0) {}
            WM(TONE1, tone_word | v); if (l > w) w = l;
            dl += 98; rem += 6; if (rem >= 13) { rem -= 13; dl++; }
        }
    }
    while ((int32_t)(cyc() - dl) < 0) {}
    WM(TONE1, off); if (w > T.late) T.late = w; T.slow += w > 160;
}
static void radio_prepare_tx(bool mirror) {
    tone_word = 0;
    gate_off();
    bench_chirps(mirror, kup, kdn);
    // Keep the chip's gain-0 calibration. Another board's DC trim is not portable.
    set_txdc_pbus(0, dc, 0);
    wd_stop();
    NmiTimSetFunc(wd_isr);
}

// Each failure restores the previous receive path. The independent timer
// removes the gate even when a higher-level task misses its deadline.
enum tx_status_t { SLOT_SENT, SLOT_LATE, SLOT_FAULT };

static tx_status_t IRAM_ATTR radio_send(uint32_t launch, const bench_slot_t *slot) {
    if (slot->channel >= 80 || slot->receive) return SLOT_FAULT;
    tune_tx(slot->channel);
    if (!scale_set() || !pll_ok()) return SLOT_FAULT;
    if ((int32_t)(launch - PATH_CYC - cycles()) < 160) return SLOT_LATE;
    path_save();
    const uint32_t base = RD(TONE1) & ~(KMASK | SCALE | GATE);
    while ((int32_t)(cycles() - (launch - PATH_CYC)) < 0) {}
    tone_word = base | GATE;
    wd_start(3600);
    const bool path = path_on();
    bool early = (int32_t)(launch - cycles()) >= 0;
    if (path && early && !wd_fired) play(launch, base | KC, slot->symbols);
    tone_word = 0;
    gate_off();
    path_off();
    wd_stop();
    if (wd_fired || !path) return SLOT_FAULT;
    return early ? SLOT_SENT : SLOT_LATE;
}
#undef cyc
#undef WR
#undef RD

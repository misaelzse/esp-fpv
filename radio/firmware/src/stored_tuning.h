/* Fast channel changes. Needs hop_capture.h.
 *
 * phy_set_freq writes the divider of the synthesizer and then searches for the capacitor code that brings its
 * oscillator into range: up to 20 codes, each with a wait of 20 us. The code of a channel only moves with
 * temperature. So the search is done once for each channel, and later visits write the divider and the code that
 * it found. The PHY library changes Wi-Fi channels in the same way, from a table (set_chan_freq_sw_start).
 *
 * A code that went stale shows as a synthesizer out of range, which calls for a new search.
 *
 * The functions declared here are part of the PHY library or the ROM. */
#pragma once

#define TUNING_CHANNELS 80
#define PLL_BLOCK       0x62
#define PLL_HOST        1
#define PLL_STATUS      12 /* bits 2 and 3: the control voltage of the oscillator is out of range */

extern unsigned char phy_param[];
#define PHY_CRYSTAL phy_param[0xf3] /* what phy_set_freq passes on to rfpll_set_freq */
extern void rfpll_set_freq(unsigned mhz, unsigned crystal, int offset_khz, uint8_t divider[3]);
extern void write_rfpll_sdm(const uint8_t divider[3]);
extern unsigned rom2_read_pll_cap(void);
extern void rom2_write_pll_cap(unsigned code);

static struct {
    uint8_t divider[3];
    uint16_t code;
} tuning[TUNING_CHANNELS];

/* Tune to a channel and store how. Returns once the synthesizer has settled, with the receive path open. */
static void stored_tuning_search(unsigned channel, unsigned mhz, int offset_khz) {
    lo_move(mhz, offset_khz);
    rfpll_set_freq(mhz, PHY_CRYSTAL, offset_khz, tuning[channel].divider);
    tuning[channel].code = (uint16_t)rom2_read_pll_cap();
}
/* Go back to a channel that was searched before. The synthesizer needs HOP_SETTLE_US after this returns. */
static void stored_tuning_set(unsigned channel) {
    write_rfpll_sdm(tuning[channel].divider);
    rom2_write_pll_cap(tuning[channel].code);
}
/* Whether the oscillator is in range, once it has settled. */
static bool stored_tuning_locked(void) {
    return !(rom1_chip_i2c_readReg(PLL_BLOCK, PLL_HOST, PLL_STATUS) >> 2 & 3u);
}

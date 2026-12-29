/* A simulated clock and the tone generator of the radio: its registers, the functions of the PHY library that open it, and
 * the signal that results from the time of every write. */
#pragma once
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>

#define CPU_MHZ     160
#define CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ CPU_MHZ
#define STEP_MHZ    (160. / 4096)
#define CHANNEL_MHZ 4. /* above the synthesizer */
#define FINE_STEPS  (1u << 29)
#define TONE_AMPLITUDE 96

static uint64_t cycles;
static uint32_t tone_register = FINE_STEPS, rest_register = 0x5a0;
static bool path_open, masked;
static unsigned tuned_caps, attenuation;
static unsigned char phy_param[512];

/* The tone as it was after each write, since tones was last set to 0. */
static struct {
    uint64_t at;
    double mhz; /* 0 while it is off */
} tone[1 << 17];
static unsigned tones;
static void (*packet_begins)(void);

static int64_t now_us(void) { return (int64_t)(cycles / CPU_MHZ); }
static int64_t esp_timer_get_time(void) {
    cycles += 50;
    return now_us();
}
static uint32_t esp_cpu_get_cycle_count(void) { return (uint32_t)(cycles += 3); }
static uint32_t register_read(uint32_t address) {
    cycles += 8;
    assert(address == 0x60006040 || address == 0x60006050);
    return address == 0x60006040 ? tone_register : rest_register;
}
static void register_write(uint32_t address, uint32_t value) {
    cycles += 4;
    if (address == 0x60006050) {
        assert(value >> 2 == rest_register >> 2);
        rest_register = value;
        return;
    }
    assert(address == 0x60006040 && value >> 19 == FINE_STEPS >> 19);
    const bool on = value >> 18 & 1, was_on = tones && tone[tones - 1].mhz;
    tone_register = value;
    if (!on && !was_on) return;
    assert(!on || (path_open && masked && tuned_caps));
    assert(tones < sizeof(tone) / sizeof(*tone));
    if (on && !was_on && packet_begins) packet_begins();
    attenuation = -(value >> 10) & 255;
    tone[tones].at = cycles;
    tone[tones++].mhz = on ? ((value & 1023) << 2 | (rest_register & 3)) * STEP_MHZ : 0;
}
#define REG_READ(address)         register_read(address)
#define REG_WRITE(address, value) register_write(address, value)

static unsigned mask_interrupts(void) {
    masked = true;
    return 0;
}
#define portSET_INTERRUPT_MASK_FROM_ISR()         mask_interrupts()
#define portCLEAR_INTERRUPT_MASK_FROM_ISR(before) ((void)(before), masked = false)

/* How long these take is an estimate. */
static void txcal_debuge_mode(void) {
    cycles += 40 * CPU_MHZ;
    path_open = true;
}
static void txcal_work_mode(void) {
    assert(!(tone_register >> 18 & 1));
    cycles += 40 * CPU_MHZ;
    path_open = false;
    tuned_caps = 0;
}
static void rom_set_txcap_reg(const unsigned char *caps, unsigned wifi_channel) {
    assert(caps == phy_param + 344 && wifi_channel >= 1 && wifi_channel <= 13);
    tuned_caps = wifi_channel;
}
/* It also turns the tone on. The sender has to keep it off until the packet starts. */
static void start_tx_tone_step(int on, int step, int quarters, int second_on, int second_step, int second_quarters) {
    assert(on == 1 && !second_on && !second_step && !second_quarters && step >= 0);
    rest_register = (rest_register & ~3u) | (step & 3);
    tone_register = FINE_STEPS | 1u << 18 | (uint32_t)(-quarters & 255) << 10 | (uint32_t)step >> 2;
}

/* The signal on the channel at `rate` samples in a microsecond, from the cycle `begin` on. */
static void tone_receive(uint64_t begin, unsigned count, double rate, double *re, double *im) {
    double turns = 0, mhz = 0, from = (double)begin;
    unsigned next = 0;
    for (unsigned i = 0; i < count; i++) {
        const double at = (double)begin + i * CPU_MHZ / rate;
        for (; next < tones && (double)tone[next].at <= at; next++) {
            if (mhz) turns += (mhz - CHANNEL_MHZ) * ((double)tone[next].at - from) / CPU_MHZ;
            from = (double)tone[next].at;
            mhz = tone[next].mhz;
        }
        const double angle = 2 * M_PI * (turns + (mhz - CHANNEL_MHZ) * (at - from) / CPU_MHZ);
        re[i] = mhz ? TONE_AMPLITUDE * cos(angle) : 0;
        im[i] = mhz ? TONE_AMPLITUDE * sin(angle) : 0;
    }
}

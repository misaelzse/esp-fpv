/* Sends a planned packet with the radio of the ESP32-C3. Included by bench_radio.h.
 *
 * The radio has a tone generator, with which its PHY library calibrates the transmitter. A LoRa packet is a tone that
 * changes its frequency, so the core writes a new one twice in a microsecond. The synthesizer stays where reception needs
 * it, 4 MHz below the channel. A weak carrier goes out there, and a weaker mirror image of the packet another 4 MHz below.
 *
 * The method follows lora_tx.h of ChiplessLRS by HoarderSam, and esp32-iq-tx by whstudio123, GPL-3.0 and GPL-3.0-or-later. The functions
 * declared here are part of the PHY library. */
#pragma once
#include "esp_attr.h"
#include "esp_cpu.h"
#include "lora_modulator.h"

#define TONE_REG         0x60006040u /* frequency in the lower bits, level, and whether it is on */
#define TONE_REST_REG    0x60006050u /* the last two bits of the frequency */
#define TONE_FREQUENCY   0x3ffu
#define TONE_REST        0x3u
#define TONE_ON          (1u << 18)
#define TONE_ATTENUATION 127 /* quarters of a dB below the strongest tone: the weakest level */
/* One frequency step is 160 MHz / 4096. These count in 1/65536 of one: the distance from the synthesizer to the channel,
 * and what a sample of the plan has to turn for 2^32 of them, over two samples. */
#define TONE_CENTER      6710886
#define TONE_PER_TURN    3355443
#define TONE_CYCLES      (2 * CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ / (LORA_TX_RATE / 1000000))

#define TX_KEY_US        100 /* to open the transmitter, with a margin */
#define TX_CAPS          344 /* in phy_param: how the output stage is tuned for each Wi-Fi channel */

extern unsigned char phy_param[];
extern void txcal_debuge_mode(void);
extern void txcal_work_mode(void);
extern void start_tx_tone_step(int on, int step, int attenuation, int second_on, int second_step, int second_attenuation);
extern void rom_set_txcap_reg(const unsigned char *caps, unsigned wifi_channel);

/* The Wi-Fi channel, 1 to 13, whose center is nearest. Hop channel n is at 2400.4 + n MHz. */
static unsigned tx_wifi_channel(unsigned channel) {
    const unsigned nearest = channel < 10 ? 1 : (channel - 5) / 5;
    return nearest > 13 ? 13 : nearest;
}

/* Follow the ramps from now on. What rounding leaves of a frequency is added to the next one, so that the phase stays
 * right. Compiled into its caller it would run from flash. */
static void NOINLINE_ATTR IRAM_ATTR tone_play(const lora_plan_t *plan, bool mirror) {
    const lora_ramp_t *ramp = plan->ramps, *const end = ramp + plan->count;
    const uint32_t tone = REG_READ(TONE_REG) & ~TONE_FREQUENCY, rest = REG_READ(TONE_REST_REG) & ~TONE_REST;
    uint32_t step = ramp->step, delta = ramp->delta, last = ramp->end, due = esp_cpu_get_cycle_count();
    int32_t error = 0;
    for (unsigned n = 2; ramp < end; n += 2) {
        int32_t turned = (int32_t)(2 * step + delta);
        step += 2 * delta;
        if (n >= last) { /* the ramp ends with this sample or the one before. All have at least four */
            const bool before = n > last;
            if (before) turned = (int32_t)(step - 2 * delta);
            if (++ramp < end) {
                step = ramp->step, delta = ramp->delta, last = ramp->end;
                if (before) turned += (int32_t)step, step += delta;
            }
        }
        const int32_t offset = (int32_t)((int64_t)turned * TONE_PER_TURN >> 32);
        const int32_t wanted = TONE_CENTER + (mirror ? -offset : offset) + error;
        const uint32_t frequency = (uint32_t)(wanted + (1 << 15)) >> 16;
        error = wanted - (int32_t)(frequency << 16);
        while ((int32_t)(esp_cpu_get_cycle_count() - due) < 0) {}
        REG_WRITE(TONE_REST_REG, rest | (frequency & TONE_REST));
        REG_WRITE(TONE_REG, tone | TONE_ON | frequency >> 2);
        due += TONE_CYCLES;
    }
    while ((int32_t)(esp_cpu_get_cycle_count() - due) < 0) {}
    REG_WRITE(TONE_REG, tone & ~TONE_ON);
}

/* Send a packet on the hop channel that the synthesizer is tuned to. It starts at `when_us` or as soon after that as
 * possible, but not after `latest_us`. `mirror` is for the falling chirps of a link with an even UID. Returns whether it was
 * sent. The transmitter is off when this returns, and the receive path is still closed. */
static bool tx_send(const lora_plan_t *plan, bool mirror, unsigned channel, int64_t when_us, int64_t latest_us) {
    while (esp_timer_get_time() < when_us - 2 * TX_KEY_US) {}
    const unsigned irq = portSET_INTERRUPT_MASK_FROM_ISR();
    while (esp_timer_get_time() < when_us - TX_KEY_US) {}
    bool sent = esp_timer_get_time() <= latest_us;
    if (sent) {
        txcal_debuge_mode();
        rom_set_txcap_reg(phy_param + TX_CAPS, tx_wifi_channel(channel));
        start_tx_tone_step(1, TONE_CENTER >> 16, TONE_ATTENUATION, 0, 0, 0);
        REG_WRITE(TONE_REG, REG_READ(TONE_REG) & ~TONE_ON);
        while (esp_timer_get_time() < when_us) {}
        sent = esp_timer_get_time() <= latest_us;
        if (sent) tone_play(plan, mirror);
        txcal_work_mode();
    }
    portCLEAR_INTERRUPT_MASK_FROM_ISR(irq);
    return sent;
}

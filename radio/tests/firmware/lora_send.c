/* Runs the sender against the registers of the radio and decodes every packet from the time of the writes. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "tone_generator.h"
#include "tone_decoder.h"
#include "lora_send.h"

#define PACKETS 100

static lora_plan_t plan;

static void packets_decode(void) {
    double worst_us = 0;
    for (unsigned k = 0; k < PACKETS; k++) {
        const bool mirror = k & 1;
        uint8_t data[LORA_BYTES], heard[LORA_BYTES];
        double error_us;
        for (unsigned i = 0; i < LORA_BYTES; i++) data[i] = (uint8_t)(256 * drand48());
        lora_plan(data, &plan);
        const int64_t when_us = esp_timer_get_time() + 300 + (int64_t)(500 * drand48());
        tones = 0;
        const bool sent = tx_send(&plan, mirror, (unsigned)(80 * drand48()), when_us, when_us + 20);
        assert(sent && !path_open && !masked && !tone[tones - 1].mhz && attenuation == TONE_ATTENUATION);
        assert(fabs((double)(tone[tones - 1].at - tone[0].at) / CPU_MHZ - LORA_TX_US) < 1);
        const bool decoded = tone_decode(when_us, mirror, heard, &error_us);
        assert(decoded && !memcmp(heard, data, sizeof(data)));
        worst_us = fmax(worst_us, fabs(error_us));
    }
    assert(worst_us < 2);
    printf("OK sender: %u of %u packets decoded, start within %.2f us\n", PACKETS, PACKETS, worst_us);
}

/* A packet that cannot start in time is not sent, and the transmitter goes off again. */
static void late_packets_stay_away(void) {
    const int64_t when_us = esp_timer_get_time();
    tones = 0;
    const bool missed = tx_send(&plan, false, 5, when_us - 10, when_us - 5);
    const bool too_short = tx_send(&plan, false, 5, when_us + 10, when_us + 20);
    assert(!missed && !too_short && !tones && !path_open && !masked);
}

int main(void) {
    lora_track_init();
    packets_decode();
    late_packets_stay_away();
    assert(tx_wifi_channel(0) == 1 && tx_wifi_channel(41) == 7 && tx_wifi_channel(79) == 13);
}

/* Decodes what the simulated tone generator sent, with the receiver of this firmware. */
#pragma once
#include "lora_track.h"
#include "tone_generator.h"

#define PACKET_MARGIN_US 40 /* recorded before a packet */
#define TONE_SAMPLES     (2 * (3328 + 100))

/* `due_us` is when the packet was to start. Stores how far from that it began. */
static bool tone_decode(int64_t due_us, bool mirror, uint8_t data[LORA_BYTES], double *error_us) {
    static double re[TONE_SAMPLES], im[TONE_SAMPLES];
    static iq16_t samples[TONE_SAMPLES];
    tone_receive((uint64_t)(due_us - PACKET_MARGIN_US) * CPU_MHZ, TONE_SAMPLES, 2, re, im);
    for (unsigned i = 0; i < TONE_SAMPLES; i++)
        samples[i] = (iq16_t){(int16_t)lrint(re[i]), (int16_t)lrint(mirror ? -im[i] : im[i])};
    lora_frame_t frame;
    int32_t start = PACKET_MARGIN_US * 2 * LORA_TIME_ONE;
    if (!lora_receive(samples, TONE_SAMPLES, 127, &start, &frame) || frame.failed || frame.fixed) return false;
    for (unsigned i = 0; i < LORA_BYTES; i++) data[i] = frame.data[i];
    *error_us = start / (2. * LORA_TIME_ONE) - PACKET_MARGIN_US;
    return true;
}

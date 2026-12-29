/* Turns a 250 Hz ExpressLRS packet (LoRa SF6, 812.5 kHz) into what a tone generator has to follow. Portable C. */
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "lora_track.h"

#define LORA_TX_RATE    4000000 /* samples per second */
#define LORA_TX_SAMPLES 13312   /* 42.25 symbols */
#define LORA_TX_US      3328    /* one complete packet, without the gap between packets */
#define LORA_TX_SYMBOLS 22      /* with data */

/* A chirp is a linear frequency ramp, split once if it wraps inside the symbol. For each sample, step is added
 * to the phase and then delta to step. All three wrap at 2^32. */
typedef struct {
    uint32_t step, delta, end; /* exclusive end, in samples from the start of the packet */
} lora_ramp_t;
typedef struct {
    lora_ramp_t ramps[2 * 43]; /* 42 complete symbols and a quarter */
    unsigned count;
} lora_plan_t;

/* The chip shift of each data symbol. */
void lora_payload_symbols(const uint8_t data[LORA_BYTES], uint8_t shifts[LORA_TX_SYMBOLS]);
/* The preamble has rising chirps. The parity of the link's UID chooses the direction, so for some links the transmitter has
 * to mirror all of it. */
void lora_plan(const uint8_t data[LORA_BYTES], lora_plan_t *plan);

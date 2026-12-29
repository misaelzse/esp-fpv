/* ring_source: the raw IQ ring behind the receive DMA as a source for vidcap.
 *
 * The write position comes from the CPU cycle counter (ring_clock.h), anchored by a marker word that the DMA
 * overwrites. The register of the DMA only names a descriptor of 4092 bytes. It serves as a check, and as the
 * position after a restart of the receive path or a slip of its clock, until a new anchor is found. */
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "vidcap.h"

/* Fills in everything but idle; ctx is the source itself. Call from the task that reads the ring. */
void ring_source_init(vc_source_t *src);

/* After every sleep of that task: keeps the position right. False while the DMA stands still. */
bool ring_source_rested(vc_source_t *src);

bool ring_source_exact(void);            /* the position comes from the cycle counter */
uint32_t ring_source_anchors(void);      /* anchors set since the start */

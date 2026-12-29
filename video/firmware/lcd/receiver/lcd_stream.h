// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>

enum { STREAM_ON=1, STREAM_WIDE=2, STREAM_TEST=4, STREAM_GRAY=8 };
typedef struct {
    uint32_t frames, rows, attempts, missed, stale, full, overruns, faults, color, repaired, deferred;
} lcd_counts_t;
void stream_init(uint16_t *a,uint16_t *b);
// Set only by the LCD paint task. A generation distinguishes repeated visits to a mode.
void stream_set(unsigned mode);
void stream_paint(void);
lcd_counts_t stream_counts(void);
bool stream_live(void);

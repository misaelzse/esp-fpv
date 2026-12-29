// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>

enum { STREAM_ON=1, STREAM_WIDE=2, STREAM_TEST=4, STREAM_GRAY=8, STREAM_RECORD=16, STREAM_MUTE=32, STREAM_METER=64, STREAM_MANUAL=128, STREAM_USB=256 };
typedef struct {
    uint32_t frames, rows, attempts, missed, stale, full, overruns, faults, color, repaired, deferred;
} lcd_counts_t;
void stream_init(uint16_t *a,uint16_t *b);
// Set only by the LCD paint task. A generation distinguishes repeated visits to a mode.
void stream_set(unsigned mode);
void stream_paint(void);
void stream_quiet(void);
void stream_signal(int level);
void stream_channel(unsigned index);
bool stream_write_error(void);
lcd_counts_t stream_counts(void);
bool stream_live(void);

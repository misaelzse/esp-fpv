// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

typedef struct {uint8_t channel,wide,gray,automatic,meter,english;} lcd_prefs_t;
static inline bool prefs_valid(lcd_prefs_t v)
{
    return v.channel<48&&v.wide<=1&&v.gray<=1&&v.automatic<=1&&v.meter<=1&&v.english<=1;
}
bool prefs_load(lcd_prefs_t *cfg);
bool prefs_store(lcd_prefs_t cfg);

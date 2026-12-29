// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>
typedef enum { KEY_IDLE, KEY_TAP, KEY_HOLD } action_t;
typedef struct { uint32_t changed, pressed; bool raw, down, armed, long_sent; } lcd_key_t;
action_t key_read(lcd_key_t *k, bool pressed, uint32_t now);

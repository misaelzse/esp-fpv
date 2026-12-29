// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>
void lcd_receiver_init(void);
unsigned lcd_boot_channel(void);
bool lcd_console_key(uint8_t key);
bool lcd_storage_idle(void);
void lcd_receiver_ready(void);

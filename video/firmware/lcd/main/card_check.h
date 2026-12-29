// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"
#include "volume_probe.h"

typedef struct {
    esp_err_t result;
    uint32_t mib;
    media_info_t media;
    bool found;
    bool repeated;
    bool mounted;
    char drive[3];
    uint8_t format,mount_result;
} sd_status_t;
void sd_check(void);
#ifdef LCD_LOCAL_STORAGE
bool sd_same_card(void);
void sd_write_counters(void);
bool sd_format_supported(void);
bool sd_make_fat32(uint8_t *workspace);
#endif
extern sd_status_t sd_status;

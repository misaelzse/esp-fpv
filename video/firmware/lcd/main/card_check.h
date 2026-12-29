// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"

typedef struct {
    esp_err_t result;
    uint32_t mib;
    bool found;
    bool repeated;
} sd_status_t;
void sd_check(void);
extern sd_status_t sd_status;

/* SPDX-License-Identifier: GPL-3.0-or-later */
#pragma once
#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    uint8_t channel;
    bool receive, sync;
    uint8_t symbols[43];
} bench_slot_t;

void tx_reset(const uint8_t uid[4], int64_t now);
bool tx_input(const char *line, int64_t now, char reply[64]);
bool tx_poll(int64_t now, bool button);
bool tx_started(void);
bool tx_slot(unsigned slot, int64_t now, bench_slot_t *out);
void tx_result(bool sent);
bool tx_reply(const uint8_t packet[8], int64_t now, char report[100]);
void tx_finish(void);

#ifdef __cplusplus
}
#endif

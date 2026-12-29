/* SPDX-License-Identifier: GPL-3.0-or-later
 * Stands in for the transmitter: only the time that a packet needs. */
#pragma once
#define PATH_US   32
#define PACKET_US_SENT 3328

enum tx_status_t { SLOT_SENT, SLOT_LATE, SLOT_FAULT };
static bool radio_broken;

static void gate_off() {}
static void wd_stop() {}
static void radio_prepare_tx(bool) {}
static tx_status_t radio_send(uint32_t launch, const bench_slot_t *) {
    if (radio_broken) return SLOT_FAULT;
    if ((int32_t)(launch - PATH_US * CPU_MHZ - cycles()) < CPU_MHZ) return SLOT_LATE;
    board_cycles += launch - (uint32_t)board_cycles;
    spend_us(PACKET_US_SENT);
    return SLOT_SENT;
}

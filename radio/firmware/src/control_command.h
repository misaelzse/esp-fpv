/* The USB commands of the control board. Included by receiver.c after elrs_receiver.h.
 *
 *   CONTROLS?    CONTROLS 1, which tells an app that this is the control board
 *   CONTROLREAD  report the sticks of the radio with the stored link for up to 180 seconds (elrs_receiver.h)
 *   BENCH65      a control session with the stored link (bench_radio.h). The only command that transmits
 */
#pragma once
#include "bench_radio.h"

#define CONTROL_READ_SECONDS 180

/* Each of these returns what is left to reply, or NULL. */
static const char *control_read(void) {
    uint8_t uid[4];
    if (burst_serial_port() != BURST_SERIAL_USB) return "ERR usb\n";
    if (!elrs_uid_load(uid)) return "ERR uid\n";
    const char *error = rx_run_mode(uid, CONTROL_READ_SECONDS, true);
    memset(uid, 0, sizeof(uid));
    return error;
}
static const char *control_session(void) {
    uint8_t uid[4];
    if (burst_serial_port() != BURST_SERIAL_USB || !elrs_uid_load(uid)) return "ERR bench\n";
    const char *error = bench_run(uid);
    memset(uid, 0, sizeof(uid));
    return error;
}

static bool control_command(const char *line) {
    const char *answer;
    if (!strcmp(line, "CONTROLS?")) answer = burst_serial_port() == BURST_SERIAL_USB ? "CONTROLS 1\n" : "ERR usb\n";
    else if (!strcmp(line, "CONTROLREAD")) answer = control_read();
    else if (!strcmp(line, "BENCH65")) answer = control_session();
    else return false;
    if (answer) reply(answer);
    return true;
}

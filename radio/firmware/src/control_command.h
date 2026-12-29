/* The USB commands of the control board. Included by receiver.c after elrs_receiver.h.
 *
 *   CONTROLS?    CONTROLS 1, which tells an app that this is the control board
 *   MODES?       MODES 3, the positions of the mode switch: 0 Angle, 1 Horizon, 2 Air
 *   AUXES?       AUXES 6, the switches that BX moves in a session of DRIVE65: AUX3 to AUX8
 *   CONTROLREAD  report the sticks of the radio with the stored link for up to 180 seconds (elrs_receiver.h)
 *   BENCH65      a control session with the stored link (bench_radio.h) that arms while a button is held, for 2 seconds
 *   DRIVE65 1700 the same with an arm switch, free sticks while armed, and this highest throttle, 1100 to 2000
 *
 * Only the last two transmit. */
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
/* Without a highest throttle, the session follows the rules of BENCH65. */
static const char *control_session(unsigned highest_throttle) {
    uint8_t uid[4];
    if (burst_serial_port() != BURST_SERIAL_USB || !elrs_uid_load(uid)) return "ERR bench\n";
    const char *error = highest_throttle ? drive_run(uid, highest_throttle) : bench_run(uid);
    memset(uid, 0, sizeof(uid));
    return error;
}

static const char *control_drive(const char *line) {
    const unsigned highest_throttle = drive_limit(line);
    return highest_throttle ? control_session(highest_throttle) : "ERR bench\n";
}

static bool control_command(const char *line) {
    const char *answer;
    if (!strcmp(line, "CONTROLS?")) answer = burst_serial_port() == BURST_SERIAL_USB ? "CONTROLS 1\n" : "ERR usb\n";
    else if (!strcmp(line, "MODES?")) answer = "MODES 3\n";
    else if (!strcmp(line, "AUXES?")) answer = "AUXES 6\n";
    else if (!strcmp(line, "CONTROLREAD")) answer = control_read();
    else if (!strcmp(line, "BENCH65")) answer = control_session(0);
    else if (!strncmp(line, "DRIVE65", 7)) answer = control_drive(line);
    else return false;
    if (answer) reply(answer);
    return true;
}

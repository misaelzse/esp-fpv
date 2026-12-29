/* Which USB lines reach the transmitter: BENCH65 and DRIVE65 with a limit, over USB, with a stored link and with a first line
 * of controls. */
#include "session_board.h"

static bool link_stored;
static bool elrs_uid_load(uint8_t uid[4]) {
    if (link_stored) memcpy(uid, link_uid, 4);
    return link_stored;
}
static unsigned listened;
static const char *rx_run_mode(const uint8_t uid[4], int seconds, bool controls) {
    (void)uid, (void)seconds, (void)controls;
    listened++;
    return "RXEND\n";
}
#include "control_command.h"

static bool gives_controls;
static int64_t line_due_us;
static unsigned lines;
static int host(char *line, size_t size) {
    if (!gives_controls || lines == 5 || now_us() < line_due_us) return 0;
    line_due_us = now_us() + 60000;
    return snprintf(line, size, "B2 %05u 1500 1500 1500 1000 0 0", ++lines) > 0;
}

static unsigned sent;
static void packet(void) {
    tones = 0;
    assert(++sent < 1000); /* the lines last 0.6 s */
}

/* Gives the board one line outside a session. Returns whether it transmitted. */
static bool transmits(const char *line) {
    tones = sent = lines = 0, output_size = 0, output[0] = 0;
    line_due_us = now_us() + PREPARE_US + TUNING_CHANNELS * TUNE_US + 20000;
    control_command(line);
    assert(!path_open && !(tone_register >> 18 & 1));
    return sent || tones;
}
static void no_other_line_transmits(void) {
    static const char *const others[] = {
        "", "BENCH65 ", " BENCH65", "bench65", "BENCH6", "BENCH650", "BENCH65 1", "BENCH65\r", "STOP", "CONTROLS?", "MODES?", "AUXES?", "CONTROLREAD",
        "BX 0 0 0 0 0 0", "BX 2 2 2 2 2 2",
        "B2 00001 1500 1500 1500 1000 0 0", "B2 00001 1500 1500 1500 1000 0 1", "ELRSTX", "ELRSTX 1", "ELRSTXFIXED 1",
        "ELRSTXTONE 1", "ELRSDEMO 1", "LORAHOPTX", "LORAHOPTX 1", "LORAHOPRX", " DRIVE65 1700", "drive65 1700", "DRIVE6 1700",
    };
    for (unsigned i = 0; i < sizeof(others) / sizeof(*others); i++) assert(!transmits(others[i]));
    char line[9];
    for (unsigned at = 0; at < 7; at++) {
        for (int c = 0; c < 256; c++) {
            strcpy(line, "BENCH65");
            if ((char)c == line[at]) continue;
            line[at] = (char)c;
            assert(!transmits(line) && !output_size);
        }
    }
}

static void drive_needs_a_limit(void) {
    static const char *const wrong[] = {
        "DRIVE65", "DRIVE65 ", "DRIVE65 1099", "DRIVE65 2001", "DRIVE65 170", "DRIVE65 17000", "DRIVE65 1700 ", "DRIVE65 17a0",
    };
    for (unsigned i = 0; i < sizeof(wrong) / sizeof(*wrong); i++) assert(!transmits(wrong[i]) && !strcmp(output, "ERR bench\n"));
}

static void questions_are_answered(void) {
    assert(!transmits("CONTROLS?") && !strcmp(output, "CONTROLS 1\n"));
    assert(!transmits("MODES?") && !strcmp(output, "MODES 3\n"));
    assert(!transmits("AUXES?") && !strcmp(output, "AUXES 6\n"));
}

/* `ready` is how the board begins a session after `line`. */
static void a_session_needs_a_link_controls_and_usb(const char *line, const char *ready) {
    assert(transmits(line) && !strncmp(output, ready, strlen(ready)));
    gives_controls = false;
    assert(!transmits(line) && strstr(output, "BEND 0 0 0 0 0\n"));
    gives_controls = true, link_stored = false;
    assert(!transmits(line) && !strcmp(output, "ERR bench\n"));
    link_stored = true, serial_port = BURST_SERIAL_UART;
    assert(!transmits(line) && !strcmp(output, "ERR bench\n"));
    serial_port = BURST_SERIAL_USB;
}

int main(void) {
    host_sends = host;
    packet_begins = packet;
    link_stored = gives_controls = true;
    questions_are_answered();
    no_other_line_transmits();
    assert(listened == 1);
    drive_needs_a_limit();
    a_session_needs_a_link_controls_and_usb("BENCH65", "BENCH65 READY 2\n");
    a_session_needs_a_link_controls_and_usb("DRIVE65 1100", "DRIVE65 READY 1\n");
    a_session_needs_a_link_controls_and_usb("DRIVE65 2000", "DRIVE65 READY 1\n");
    puts("OK commands: only BENCH65 and DRIVE65 with a limit transmit, over USB, with a stored link and controls");
}

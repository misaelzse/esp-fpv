/* The rules of DRIVE65 alone: when they arm, what they send while armed, every refusal and every end. Limits are written as
 * numbers, so that a change of one in the firmware shows here. */
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include "drive_protocol.h"

#define COMMAND_US 40000
#define PACKET_US  4000
#define LIMIT      1700

static const uint8_t uid[] = {0x12, 0x34, 0x56, 0x79}; /* invented */

/* A board with an app and a drone. The reports of the drone are fresh unless a test holds them back. */
static struct {
    bench_state_t state;
    int64_t now;
    bench_controls_t app;
    const char *mode;
    bool link_silent, mode_silent, battery_silent;
} desk;
#define board (&desk.state)

static void drone_reports(void) {
    bench_telemetry_t *t = &board->tlm;
    if (!desk.link_silent) t->response_at = t->link_at = desk.now;
    if (!desk.battery_silent) t->battery_at = desk.now;
    if (desk.mode_silent) return;
    strcpy(t->mode, desk.mode);
    t->mode_at = desk.now;
}
/* The packets of this time. The board looks at everything before each of them. */
static void wait_us(int64_t us) {
    for (const int64_t end = desk.now + us; desk.now < end; desk.now += PACKET_US) {
        drone_reports();
        drive_watch(board, desk.now, false);
    }
}
static bool send(const char *line) { return drive_line(board, line, desk.now); }
static const char *written(unsigned number, bench_controls_t c) {
    static char line[64];
    snprintf(line, sizeof(line), "B2 %05u %04u %04u %04u %04u %u %u", number, c.roll, c.pitch, c.yaw, c.throttle, c.mode,
             c.arm);
    return line;
}
/* The next command, `gap_us` after the last one. */
static void command_after(int64_t gap_us) {
    wait_us(gap_us);
    const bool accepted = send(written(board->sequence % 99999 + 1, desk.app));
    assert(accepted && !board->stopped);
}
static void commands(int64_t us) {
    for (int64_t spent = 0; spent < us; spent += COMMAND_US) command_after(COMMAND_US);
}

/* The answer to the last command, without its number and time. */
static bool answers(const char *wanted) {
    char line[64], state[32];
    unsigned number, live, asking, armed, ms;
    char reason[16];
    drive_ack(board, desk.now, line);
    const int fields = sscanf(line, "BA2 %u %u %u %u %15s %u\n", &number, &live, &asking, &armed, reason, &ms);
    assert(fields == 6 && number == board->sequence && (asking || !ms));
    snprintf(state, sizeof(state), "%u %u %u %s", live, asking, armed, reason);
    return !strcmp(state, wanted);
}
static bool arm_is_low(void) { return !board->armed_request && !board->request.arm && board->request.throttle == 1000; }

/* A session with a drone that is ready to arm. */
static void open_desk(void) {
    memset(&desk, 0, sizeof(desk));
    desk.now = 10000000;
    desk.app = bench_idle;
    desk.mode = "ANGL*";
    board->request = bench_idle;
    board->highest_throttle = LIMIT;
    board->last_usb = desk.now;
    board->tlm.model_match = true;
    board->tlm.links = 2;
    board->tlm.lq = 85;
    board->tlm.batteries = 2;
    board->tlm.power_profile = 2;
    commands(400000);
    assert(answers("1 0 0 ready"));
}
static void ask(void) {
    desk.app.arm = true;
    command_after(COMMAND_US);
    assert(answers("1 1 0 ready"));
}
static void raise_arm(void) {
    ask();
    commands(320000);
    assert(answers("1 1 1 ready"));
}
static void open_armed(void) {
    open_desk();
    raise_arm();
    desk.mode = "ANGL";
    command_after(COMMAND_US);
    assert(answers("1 1 1 armed"));
}
static void release(void) {
    desk.app.arm = false;
    command_after(COMMAND_US);
    assert(arm_is_low() && !board->refused);
}
static bool refused(const char *reason) {
    char wanted[32];
    snprintf(wanted, sizeof(wanted), "1 0 0 %s", reason);
    return arm_is_low() && answers(wanted);
}

static void limits_are_numbers(void) {
    assert(drive_limit("DRIVE65 1100") == 1100 && drive_limit("DRIVE65 1193") == 1193 && drive_limit("DRIVE65 2000") == 2000);
    static const char *const wrong[] = {
        "DRIVE65", "DRIVE65 ", "DRIVE65 1099", "DRIVE65 2001", "DRIVE65 0000", "DRIVE65 9999", "DRIVE65 170", "DRIVE65 01700",
        "DRIVE65 17000", "DRIVE65 1700 ", "DRIVE65  1700", "DRIVE65 +170", "DRIVE65 1a00", "DRIVE651700", "DRIVE66 1700",
        "drive65 1700", " DRIVE65 1700", "BENCH65", "",
    };
    for (unsigned i = 0; i < sizeof(wrong) / sizeof(*wrong); i++) assert(!drive_limit(wrong[i]));
}

/* 300 ms of commands, not of time, raise the arm channel. */
static void the_switch_arms(void) {
    open_desk();
    ask();
    const int64_t asked = desk.now;
    while (desk.now - asked < 280000) {
        command_after(COMMAND_US);
        assert(answers("1 1 0 ready") && arm_is_low());
    }
    wait_us(COMMAND_US);
    assert(arm_is_low());
    command_after(0);
    assert(desk.now - asked == 320000 && answers("1 1 1 ready"));
    char line[64], wanted[64];
    drive_ack(board, desk.now, line);
    snprintf(wanted, sizeof(wanted), "BA2 %u 1 1 1 ready 320\n", board->sequence);
    assert(!strcmp(line, wanted));
    commands(1000000); /* a drone that reports late */
    desk.mode = "ANGL";
    command_after(COMMAND_US);
    assert(answers("1 1 1 armed"));
}

/* As with a remote control, the position of the mode switch does not matter. */
static void the_switch_arms_in_every_mode(void) {
    static const struct { elrs_mode_t wanted; const char *ready, *armed; } modes[] = {
        {ELRS_ANGLE, "ANGL*", "ANGL"}, {ELRS_HORIZON, "HOR*", "HOR"}, {ELRS_AIR, "AIR*", "AIR"}, {ELRS_AIR, "ACRO*", "ACRO"},
    };
    for (unsigned i = 0; i < sizeof(modes) / sizeof(*modes); i++) {
        open_desk();
        desk.app.mode = modes[i].wanted;
        desk.mode = modes[i].ready;
        command_after(COMMAND_US);
        assert(answers("1 0 0 ready"));
        raise_arm();
        desk.mode = modes[i].armed;
        command_after(COMMAND_US);
        assert(answers("1 1 1 armed") && board->request.mode == modes[i].wanted);
        desk.mode = modes[i].ready;
        release();
        commands(400000);
        assert(answers("1 0 0 ready"));
    }
}

/* Everything has to be right before the switch is moved. What is wrong refuses until the switch has been low. */
static void link_too_weak(void) { board->tlm.lq = 59; }
static void link_too_new(void) { board->tlm.links = 1; }
static void drone_blocked(void) { desk.mode = "ANGL!"; }
static void other_mode(void) { desk.mode = "ALTH*"; }
static void drone_waits_for_gps(void) { desk.mode = "ANGL?"; }
static void drone_armed_already(void) { desk.mode = "ANGL"; }
static void mode_too_old(void) { desk.mode_silent = true; }
static void reasons_reported(void) { board->tlm.disable_flags = 128, board->tlm.status_at = INT64_MAX; }
static void battery_once(void) { board->tlm.batteries = 1; }
static void battery_unknown(void) { board->tlm.power_profile = 0; }
static void battery_too_old(void) { desk.battery_silent = true; }
static void roll_moved(void) { desk.app.roll = 1501; }
static void pitch_moved(void) { desk.app.pitch = 1499; }
static void yaw_moved(void) { desk.app.yaw = 2000; }
static void throttle_moved(void) { desk.app.throttle = 1001; }

static const struct {
    void (*spoil)(void);
    const char *reason;
} spoils[] = {
    {link_too_weak, "link"},     {link_too_new, "link"},        {drone_blocked, "mode"},
    {other_mode, "mode"},        {drone_waits_for_gps, "mode"}, {drone_armed_already, "mode"},
    {mode_too_old, "mode"},      {reasons_reported, "mode"},    {battery_once, "power"},
    {battery_unknown, "power"},  {battery_too_old, "power"},    {roll_moved, "center"},
    {pitch_moved, "center"},     {yaw_moved, "center"},         {throttle_moved, "center"},
};
static void repair(void) {
    const bool arm = desk.app.arm;
    desk.app = bench_idle;
    desk.app.arm = arm;
    desk.mode = "ANGL*";
    desk.mode_silent = desk.battery_silent = false;
    board->tlm.lq = 85;
    board->tlm.links = board->tlm.batteries = board->tlm.power_profile = 2;
    board->tlm.disable_flags = 0, board->tlm.status_at = 0;
}
static void every_condition_counts(void) {
    for (unsigned i = 0; i < sizeof(spoils) / sizeof(*spoils); i++) {
        for (int while_asking = 0; while_asking < 2; while_asking++) {
            open_desk();
            if (while_asking) ask();
            spoils[i].spoil();
            commands(while_asking ? COMMAND_US : 2600000);
            /* An old report takes longer than asking does. It is refused if it gets old meanwhile. */
            if (while_asking && (desk.mode_silent || desk.battery_silent)) continue;
            desk.app.arm = true;
            command_after(COMMAND_US);
            assert(refused(spoils[i].reason));
            repair();
            commands(1000000);
            assert(refused(spoils[i].reason));
            release();
            raise_arm();
        }
    }
}
static void rest_takes_time(void) {
    for (int64_t rest_us = COMMAND_US; rest_us <= 400000; rest_us += COMMAND_US) {
        open_desk();
        desk.app.roll = 1600;
        command_after(COMMAND_US);
        desk.app.roll = 1500;
        commands(rest_us);
        desk.app.arm = true;
        command_after(COMMAND_US);
        assert(rest_us < 300000 ? refused("center") : answers("1 1 0 ready"));
    }
}
static void the_switch_may_not_start_high(void) {
    open_desk();
    memset(&board->tlm, 0, sizeof(board->tlm));
    board->had_link = false;
    board->sequence = 0;
    desk.link_silent = desk.mode_silent = desk.battery_silent = true;
    desk.app.arm = true;
    commands(1000000);
    assert(answers("0 0 0 link") && arm_is_low());
}

/* Between the request and the report of an armed drone. */
static void sticks_rest_until_the_drone_confirms(void) {
    void (*const moves[])(void) = {roll_moved, pitch_moved, yaw_moved, throttle_moved};
    for (unsigned i = 0; i < 4; i++) {
        open_desk();
        raise_arm();
        moves[i]();
        command_after(COMMAND_US);
        assert(refused("center"));
        repair();
        commands(2000000);
        assert(refused("center"));
    }
}
static void a_drone_that_does_not_confirm_is_refused(void) {
    open_desk();
    raise_arm();
    wait_us(COMMAND_US);
    const int64_t raised = board->arm_since;
    while (desk.now - raised < 1960000) command_after(COMMAND_US);
    assert(answers("1 1 1 ready"));
    command_after(COMMAND_US);
    assert(refused("limit"));

    static const char *const others[] = {"ANGL!", "ANGL?", "HOR!", "AIR!", "ALTH", "WAIT", ""};
    for (unsigned i = 0; i < sizeof(others) / sizeof(*others); i++) {
        open_desk();
        raise_arm();
        desk.mode = others[i];
        command_after(COMMAND_US);
        assert(refused("mode"));
    }
}

static void sticks_are_free_while_armed(void) {
    open_armed();
    static const char *const modes[] = {"ANGL", "HOR", "ACRO", "AIR", "ALTH", "ANGL"};
    for (unsigned i = 0; i < 600; i++) {
        desk.app = (bench_controls_t){1000 + i % 1001, 2000 - i % 1001, 1000 + 7 * i % 1001, 1000 + 3 * i % 701, i / 100 % 3, true};
        desk.mode = modes[i / 100];
        command_after(COMMAND_US);
        assert(!memcmp(&board->request, &desk.app, sizeof(desk.app)) && answers("1 1 1 armed"));
    }
    assert(desk.now - board->arm_since > 20000000);
}
/* What only matters before arming does not disarm. */
static void trifles_do_not_disarm(void) {
    open_armed();
    desk.app.throttle = 1600;
    board->tlm.lq = 5;
    board->tlm.links = 1;
    board->tlm.batteries = board->tlm.power_profile = 0;
    board->tlm.disable_flags = 128, board->tlm.status_at = INT64_MAX;
    desk.mode_silent = desk.battery_silent = true;
    commands(5000000);
    assert(answers("1 1 1 armed"));
    const int64_t gaps[] = {100000, 156000, 188000, 192000, 240000, 276000};
    for (unsigned i = 0; i < sizeof(gaps) / sizeof(*gaps); i++) {
        command_after(gaps[i]);
        assert(answers("1 1 1 armed") && board->request.throttle == 1600);
    }
    desk.link_silent = true;
    commands(960000);
    assert(answers("1 1 1 armed"));
}
static void a_pause_while_asking_begins_again(void) {
    open_desk();
    ask();
    command_after(184000);
    command_after(192000);
    const int64_t begun = desk.now;
    while (desk.now - begun < 280000) {
        assert(answers("1 1 0 ready"));
        command_after(COMMAND_US);
    }
    assert(answers("1 1 0 ready"));
    command_after(COMMAND_US);
    assert(answers("1 1 1 ready"));
}

/* Arm and throttle go low with the same command. Throttle stays there until the app has lowered its own. */
static void the_switch_disarms(void) {
    open_armed();
    desk.app = (bench_controls_t){1800, 1200, 1900, 1650, ELRS_HORIZON, true};
    desk.mode = "HOR";
    commands(400000);
    desk.app.arm = false;
    command_after(COMMAND_US);
    assert(arm_is_low() && answers("1 0 0 disarm") && board->request.roll == 1800 && board->request.mode == ELRS_HORIZON);
    commands(400000); /* a drone that still reports armed */
    assert(arm_is_low() && answers("1 0 0 disarm"));
    desk.mode = "HOR*";
    commands(400000);
    assert(arm_is_low() && answers("1 0 0 center"));
    desk.app = bench_idle;
    command_after(COMMAND_US);
    desk.app.throttle = 1400;
    command_after(COMMAND_US);
    assert(board->request.throttle == 1400 && !board->armed_request);
    desk.app = bench_idle;
    commands(400000);
    raise_arm();
}
static void arming_again_needs_a_new_report(void) {
    open_armed();
    desk.mode_silent = true;
    strcpy(board->tlm.mode, "ANGL*"); /* a report from before the switch went low */
    board->tlm.mode_at = desk.now;
    release();
    commands(400000);
    assert(answers("1 0 0 disarm"));
    desk.app.arm = true;
    commands(400000);
    assert(refused("disarm"));
    desk.mode = "ANGL*";
    desk.mode_silent = false;
    commands(400000);
    assert(refused("disarm"));
    release();
    raise_arm();
}
/* A mode takes two answers of the drone, which may have to be repeated. */
static void a_report_can_be_older_than_the_release(void) {
    open_desk();
    raise_arm();
    release();
    desk.app.throttle = 1600;
    commands(280000);
    assert(answers("1 0 0 disarm") && arm_is_low());
    command_after(COMMAND_US);
    assert(answers("1 0 0 center") && board->request.throttle == 1600 && !board->armed_request);
}
/* It may have missed the last packets with arm low, of this session or of the one before. */
static void a_drone_that_may_be_armed_gets_no_throttle(void) {
    open_desk();
    desk.app.throttle = 1600;
    memset(board->tlm.mode, 0, sizeof(board->tlm.mode));
    desk.mode_silent = true;
    commands(400000);
    assert(board->request.throttle == 1000);
    desk.mode_silent = false;
    desk.mode = "ANGL";
    commands(400000);
    assert(board->request.throttle == 1000);
    desk.mode = "HOR!";
    command_after(COMMAND_US);
    assert(board->request.throttle == 1600 && !board->armed_request);

    open_armed();
    release();
    desk.app.throttle = 1600;
    commands(400000);
    assert(board->request.throttle == 1000);
    desk.mode = "ANGL*";
    command_after(COMMAND_US);
    assert(board->request.throttle == 1600 && !board->armed_request);
}
static void a_drone_that_disarms_itself_is_followed(void) {
    static const char *const modes[] = {"ANGL*", "ANGL!", "HOR!", "ACRO*", "AIR?"};
    for (unsigned i = 0; i < sizeof(modes) / sizeof(*modes); i++) {
        open_armed();
        desk.app.throttle = 1500;
        desk.app.roll = 1700;
        commands(400000);
        desk.mode = modes[i];
        wait_us(PACKET_US);
        assert(arm_is_low() && board->request.roll == 1700);
        command_after(COMMAND_US);
        assert(refused("disarm"));
        desk.mode = "ANGL*";
        desk.app = bench_idle;
        desk.app.arm = true;
        commands(3000000);
        assert(refused("disarm"));
        board->tlm.links = 1; /* another reason meanwhile */
        command_after(COMMAND_US);
        assert(answers("1 0 0 link"));
        board->tlm.links = 2;
        command_after(COMMAND_US);
        assert(refused("disarm"));
        release();
        raise_arm();
    }
}

static void stop_button(void) { drive_watch(board, desk.now, true); }
static void silent_app(void) {
    wait_us(276000);
    assert(!board->stopped);
    wait_us(2 * PACKET_US);
}
/* A command that comes first, before the board has looked at the time. */
static void late_command(void) {
    desk.now += 280000;
    assert(!send(written(board->sequence + 1, desk.app)));
}
static void silent_drone(void) {
    desk.link_silent = true;
    commands(960000);
    wait_us(COMMAND_US + PACKET_US);
}
static void other_model(void) { board->tlm.model_match = false, wait_us(PACKET_US); }
static void deaf_drone(void) { board->tlm.lq = 0, wait_us(PACKET_US); }
static void failsafe(void) { desk.mode = "!FS!", wait_us(PACKET_US); }
static void stop_line(void) { assert(!send("STOP")); }
static void number_again(void) { assert(!send(written(board->sequence, desk.app))); }
static void number_left_out(void) { assert(!send(written(board->sequence + 2, desk.app))); }
static void number_one(void) { assert(!send(written(1, desk.app))); }

static void every_end_disarms(void) {
    void (*const ends[])(void) = {stop_button, silent_app, late_command, silent_drone,    other_model, deaf_drone,
                                  failsafe,    stop_line,  number_again, number_left_out, number_one};
    for (unsigned i = 0; i < sizeof(ends) / sizeof(*ends); i++) {
        open_armed();
        desk.app = (bench_controls_t){1900, 1100, 1700, 1600, ELRS_AIR, true};
        command_after(COMMAND_US);
        ends[i]();
        assert(board->stopped && arm_is_low() && bench_centered(board->request));
        assert(!send(written(board->sequence + 1, bench_idle)));
    }
}
static void switches_move_alone(void) {
    open_armed();
    desk.app.roll = 1700, desk.app.throttle = 1400;
    command_after(COMMAND_US);
    const bench_state_t before = *board;
    assert(!send("BX 0 1 2 0 2 1") && !board->stopped && answers("1 1 1 armed"));
    assert(!memcmp(board->aux, (const uint8_t[]){0, 1, 2, 0, 2, 1}, sizeof(board->aux)));
    assert(board->last_usb == before.last_usb && board->sequence == before.sequence);
    assert(!memcmp(&board->request, &before.request, sizeof(before.request)));
    uint16_t heard[ELRS_CHANNELS] = {0};
    uint8_t data[8];
    for (unsigned n = 0; n < 16; n++) {
        drive_sticks(board, uid, (uint8_t)n, data);
        assert(elrs_check(data, uid, 4) == (int)(n % 4) + 1 && data[6] & 0x80);
        elrs_channels(data, (uint8_t)n, 16, false, heard);
    }
    static const uint16_t wanted[] = {1000, 1000, 1500, 2000, 1000, 2000, 1500}; /* the mode, then AUX3 to AUX8 */
    for (unsigned i = 0; i < ELRS_SWITCHES; i++) assert(abs((int)heard[5 + i] - (int)wanted[i]) <= 10);
    /* They do not keep the session alive, and go low when it ends. */
    for (unsigned i = 0; i < 6; i++) {
        wait_us(COMMAND_US);
        assert(!board->stopped && !send("BX 2 2 2 2 2 2"));
    }
    wait_us(COMMAND_US + PACKET_US);
    assert(board->stopped && arm_is_low());
    for (unsigned n = 0; n < 16; n++) {
        drive_sticks(board, uid, (uint8_t)n, data);
        elrs_channels(data, (uint8_t)n, 16, false, heard);
    }
    for (unsigned i = 0; i < ELRS_SWITCHES; i++) assert(heard[5 + i] <= 1010);
}
static void wrong_switches_end(void) {
    static const char *const wrong[] = {"BX", "BX 0 0 0 0 0", "BX 0 0 0 0 0 3", "BX 0 0 0 0 0 0 ", "BX 0 0 0 0 0 0 0",
                                        "BX  0 0 0 0 0 0", "BX 00 0 0 0 0 0", "BX 0 0 0 0 0 -", "bx 0 0 0 0 0 0"};
    for (unsigned i = 0; i < sizeof(wrong) / sizeof(*wrong); i++) {
        open_armed();
        assert(!send(wrong[i]) && board->stopped && arm_is_low());
    }
}

/* The drone is asked for its status at rest and in flight, and never while it is about to arm or to disarm. */
static bool asks_for_status(void) { return drive_query(board, desk.now) && board->tlm.query_status; }
static void the_status_is_asked_for_from_time_to_time(void) {
    bench_telemetry_t *t = &board->tlm;
    open_armed();
    t->links = 4;
    desk.app.throttle = 1400;
    command_after(COMMAND_US);
    assert(asks_for_status());
    t->status_at = desk.now;
    commands(7900000);
    assert(!asks_for_status());
    commands(200000);
    assert(asks_for_status());
    t->request_waiting = true; /* the same question again until the drone confirms it */
    assert(asks_for_status());
    t->request_waiting = false;
    desk.app.arm = false;
    command_after(COMMAND_US);
    assert(!drive_query(board, desk.now));

    open_desk();
    t->links = 4;
    desk.app.roll = 1600; /* not at rest, where BENCH65 asks nothing */
    commands(400000);
    assert(asks_for_status());
    t->status_at = desk.now;
    commands(3900000);
    assert(!asks_for_status());
    commands(200000);
    assert(asks_for_status());
    desk.app.roll = 1500;
    commands(400000);
    desk.app.arm = true;
    command_after(COMMAND_US);
    assert(board->holding && !drive_query(board, desk.now));
}
static void wrong_lines_end(void) {
    static const char *const wrong[] = {
        "", "B2", "B2 %05u 1500 1500 1500 1000 1", "B2 %05u 1500 1500 1500 1000 0 1 ", "B2 %05u 1500 1500 1500 1000 0 2",
        "B2 %05u 1500 1500 1500 1000 3 1", "B2 %05u 0999 1500 1500 1000 0 1", "B2 %05u 2001 1500 1500 1000 0 1",
        "B2 %05u 1500 0999 1500 1000 0 1", "B2 %05u 1500 2001 1500 1000 0 1", "B2 %05u 1500 1500 0999 1000 0 1",
        "B2 %05u 1500 1500 2001 1000 0 1", "B2 %05u 1500 1500 1500 0999 0 1", "B2 %05u 1500 1500 1500 1701 0 1",
        "B2 %05u 1500 1500 1500 2000 0 1", "B2 %05u 1500 1500 1500 1000 0 0x", "b2 %05u 1500 1500 1500 1000 0 0",
        "B2 %05u 15000 1500 1500 1000 0 0", "B2  %05u 1500 1500 1500 1000 0 0",
    };
    for (unsigned i = 0; i < sizeof(wrong) / sizeof(*wrong); i++) {
        char line[64];
        open_armed();
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wformat-nonliteral"
        snprintf(line, sizeof(line), wrong[i], board->sequence + 1);
#pragma GCC diagnostic pop
        assert(!send(line) && board->stopped && arm_is_low());
    }
}

/* 66 minutes take the numbers to 99999. The drone stays armed when they begin again at 1. */
static void numbers_begin_again(void) {
    open_armed();
    desk.app.throttle = 1300;
    while (board->sequence != 99999) command_after(COMMAND_US);
    assert(answers("1 1 1 armed") && desk.now > 66 * 60000000ll);
    char line[64];
    drive_ack(board, desk.now, line);
    assert(strlen(line) < 40 && !strncmp(line, "BA2 99999 1 1 1 armed 39", 24));
    const bench_state_t last = *board;
    assert(!send("B2 00000 1500 1500 1500 1300 0 1") && board->stopped);
    *board = last;
    commands(400000);
    assert(board->sequence == 10 && answers("1 1 1 armed") && board->request.throttle == 1300);
}

/* The scales of crsf_protocol.h, in its own arithmetic. */
static unsigned fmap(unsigned x, unsigned in_min, unsigned in_max, unsigned out_min, unsigned out_max) {
    return ((x - in_min) * (out_max - out_min) * 2 / (in_max - in_min) + out_min * 2 + 1) / 2;
}
/* What the receiver hands to the flight controller for one of the four sticks. */
static unsigned crsf(const uint8_t data[8], unsigned stick) {
    uint64_t bits = 0;
    for (unsigned i = 0; i < 5; i++) bits |= (uint64_t)data[1 + i] << 8 * i;
    return fmap(bits >> 10 * stick & 1023, 0, 1023, 172, 1811);
}
static void sticks_have_the_whole_way(void) {
    const unsigned order[4] = {0, 1, 3, 2}; /* roll, pitch, yaw and throttle in the packet */
    bench_state_t b = {.armed_request = true};
    unsigned before = 0;
    for (unsigned us = 1000; us <= 2000; us++) {
        const unsigned other = 3000 - us, wanted = fmap(us, 988, 2012, 172, 1811);
        uint8_t data[8];
        uint16_t heard[ELRS_CHANNELS] = {0};
        b.request = (bench_controls_t){us, other, us, us, us % 3, true};
        drive_sticks(&b, uid, (uint8_t)us, data);
        assert(elrs_check(data, uid, 4) == (int)(us % 4) + 1 && data[6] & 0x80);
        elrs_channels(data, (uint8_t)us, 16, false, heard);
        assert(heard[4] == 2000);
        for (unsigned i = 0; i < 4; i++) {
            assert(abs((int)heard[order[i]] - (int)(i == 1 ? other : us)) <= 1);
            if (i != 1) assert(abs((int)crsf(data, order[i]) - (int)wanted) <= 1);
        }
        assert(crsf(data, 0) >= before);
        before = crsf(data, 0);
        if (us == 1000) assert(crsf(data, 0) == 191 && crsf(data, 2) == 191 && crsf(data, 1) == 1792);
        if (us == 1500) assert(crsf(data, 0) == 992 && crsf(data, 1) == 992 && crsf(data, 2) == 992 && crsf(data, 3) == 992);
        if (us == 2000) assert(crsf(data, 0) == 1792 && crsf(data, 3) == 1792 && crsf(data, 2) == 1792 && crsf(data, 1) == 191);
    }
}

int main(void) {
    limits_are_numbers();
    the_switch_arms();
    the_switch_arms_in_every_mode();
    every_condition_counts();
    rest_takes_time();
    the_switch_may_not_start_high();
    sticks_rest_until_the_drone_confirms();
    a_drone_that_does_not_confirm_is_refused();
    sticks_are_free_while_armed();
    trifles_do_not_disarm();
    a_pause_while_asking_begins_again();
    the_switch_disarms();
    arming_again_needs_a_new_report();
    a_report_can_be_older_than_the_release();
    a_drone_that_may_be_armed_gets_no_throttle();
    a_drone_that_disarms_itself_is_followed();
    every_end_disarms();
    switches_move_alone();
    wrong_switches_end();
    the_status_is_asked_for_from_time_to_time();
    wrong_lines_end();
    numbers_begin_again();
    sticks_have_the_whole_way();
    puts("OK DRIVE65 rules: arms with a switch, sticks free while armed, every refusal and every end disarms");
}

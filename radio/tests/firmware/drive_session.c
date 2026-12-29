/* Whole DRIVE65 sessions on the simulated board, with an app, a drone and losses between them: arming, flying, disarming,
 * every refusal and every end. Each packet is decoded from the tone and compared with what the app had asked for. */
#include "session_board.h"
#include "bench_radio.h"
#include "simulated_drone.h"
#include "tone_decoder.h"

#define SLOT_US    4000
#define COMMAND_US 40000
#define ANSWER_US  (-151) /* the drone's clock, compared with the slot */
#define LIMIT      1800
#define LONGEST    16000 /* packets or commands in a session */
#define SYNC_SLOTS 320   /* from one visit to the sync channel to the next */
#define NEVER      INT64_MAX
#define WEAKEST    127 /* quarters of a dB */
#define HOUR_US    3600000000ll

/* The app. It asks for arm when the board says that it is ready, and flies when the drone has confirmed. */
static struct {
    int64_t fly_us;    /* how long the switch stays high after the drone has confirmed */
    int64_t release_us; /* after the visit to the sync channel that follows then, or 0 for no wait */
    int64_t rest_us;   /* at the end of the session, with the switch low */
    unsigned flights;
    bool impatient;    /* moves the sticks before the drone has confirmed */
    bool holds_switch; /* leaves the switch high after a refusal */
    int64_t crash_us;  /* after the drone has confirmed, or 0 */
    int64_t silent_us; /* of every two seconds after the drone has confirmed, it does not answer for so long */
    bool moves_switches; /* AUX3 to AUX8, a second after the drone has confirmed */
    bool jitters;      /* like a browser: late timers, and pauses of up to 215 ms */
    enum { STOP_LINE, SILENT_APP, BUTTON, LONG_LINE, OTHER_PORT, BAD_LINE, LOST_DRONE, FAILSAFE, ENDS } end;
    int64_t end_us;    /* after the drone confirmed. NEVER: after all flights */
} script;
static struct {
    bench_controls_t controls;
    int64_t next_us, armed_us, release_us, low_until_us, over_us;
    unsigned flights, refusals, number;
    char reason[16];
    bool asking; /* like the reason, in the last answer of the board */
    bool switches_moved;
    uint16_t heard[ELRS_SWITCHES - 1]; /* what the drone had of them while it was armed */
} app;

static struct {
    int64_t at_us;
    bench_controls_t controls;
} commands[LONGEST];
static struct {
    int64_t start_us;
    unsigned channel;
    uint8_t data[LORA_BYTES];
} packets[LONGEST];
static unsigned sent, given;
static int64_t ended_us, last_answer_us;

/* The last BA2 line that the board has written. */
static void read_answer(void) {
    output[output_size] = 0;
    const char *line = output + output_size;
    while (line > output && strncmp(line, "BA2 ", 4)) line--;
    unsigned number, live, asking;
    if (sscanf(line, "BA2 %u %u %u %*u %15s", &number, &live, &asking, app.reason) != 4) return;
    assert(number == app.number);
    app.asking = asking;
}
static bench_controls_t flying(int64_t us) {
    const double t = (double)us / 1e6;
    return (bench_controls_t){(uint16_t)lrint(1500 + 500 * sin(3 * t)), (uint16_t)lrint(1500 + 500 * cos(5 * t)),
                              (uint16_t)lrint(1500 - 500 * sin(7 * t)), (uint16_t)lrint(1400 - 400 * cos(2 * t)),
                              (elrs_mode_t)fmod(t, 3), true};
}
static int64_t release_time(void) {
    const int64_t us = now_us() + script.fly_us, visits = (us - packets[0].start_us) / (SYNC_SLOTS * SLOT_US);
    return script.release_us ? packets[0].start_us + (visits + 1) * SYNC_SLOTS * SLOT_US + script.release_us : us;
}
static void pilot(void) {
    const int64_t now = now_us();
    const bool confirmed = !strcmp(app.reason, "armed");
    bench_controls_t *c = &app.controls;
    if (!c->arm) {
        if (now > app.low_until_us) *c = bench_idle;
        c->arm = app.flights < script.flights && now > app.low_until_us + 1000000 && !strcmp(app.reason, "ready");
        app.armed_us = 0;
    } else if (confirmed) {
        if (!app.armed_us) app.armed_us = now, app.release_us = release_time(), app.flights++;
        *c = script.release_us ? bench_idle : flying(now - app.armed_us);
        c->arm = now < app.release_us; /* the other sticks stay where they are for a second more */
        if (app.next_us > app.release_us && c->arm) app.next_us = app.release_us;
        if (c->arm) return;
        app.low_until_us = now + 1000000;
        if (app.flights == script.flights) app.over_us = app.low_until_us + script.rest_us;
    } else if (script.impatient) {
        c->pitch = 1400;
    }
    if (c->arm && commands[given - 1].controls.arm && !app.asking) {
        app.refusals++;
        c->arm = script.holds_switch;
        app.low_until_us = now;
    }
}
static bool is_over(void) {
    if (script.end_us != NEVER) return app.armed_us && now_us() - app.armed_us >= script.end_us;
    return app.over_us && now_us() >= app.over_us;
}

static int64_t pause_us(void) {
    if (!script.jitters) return COMMAND_US;
    return COMMAND_US + (int64_t)(15000 * drand48()) + (app.number % 25 == 24 ? 160000 : 0);
}
static int write_command(char *line, size_t size) {
    const bench_controls_t c = app.controls;
    assert(given < LONGEST);
    commands[given].at_us = now_us();
    commands[given++].controls = c;
    return snprintf(line, size, "B2 %05u %u %u %u %u %u %u", ++app.number, c.roll, c.pitch, c.yaw, c.throttle, c.mode,
                    c.arm) > 0;
}
static bool is_silent(void) { return app.armed_us && (now_us() - app.armed_us) % 2000000 >= 2000000 - script.silent_us; }
static int host(char *line, size_t size) {
    const bool over = is_over();
    if (over && script.end == BUTTON && !button_pressed) button_pressed = true, ended_us = now_us();
    if (script.crash_us && app.armed_us && now_us() - app.armed_us >= script.crash_us) drone.crashed = true;
    if (script.silent_us) drone.silent = is_silent();
    if (over && script.end == LOST_DRONE) drone.silent = true;
    if (over && script.end == FAILSAFE) drone.failsafe = true;
    if (app.armed_us && drone.armed) memcpy(app.heard, drone.channels + 6, sizeof(app.heard));
    if (script.moves_switches && !app.switches_moved && app.armed_us && now_us() - app.armed_us > 1000000) {
        app.switches_moved = true;
        return snprintf(line, size, "BX 2 1 0 2 1 0") > 0;
    }
    if (now_us() < app.next_us || (over && script.end == SILENT_APP)) return 0;
    app.next_us = now_us() + pause_us();
    if (over && script.end != LOST_DRONE && script.end != FAILSAFE) {
        ended_us = now_us();
        if (script.end == LONG_LINE) return write_command(line, size) ? -1 : 0; /* its start looks right */
        if (script.end == OTHER_PORT) serial_port = BURST_SERIAL_UART;
        if (script.end == STOP_LINE) return snprintf(line, size, "STOP") > 0;
        if (script.end == BAD_LINE) return snprintf(line, size, "B2 %05u 1500 1500 1500 1801 0 1", app.number + 1) > 0;
    }
    if (given) read_answer(), pilot();
    return write_command(line, size);
}

static unsigned number_of(unsigned k) {
    return (unsigned)((packets[k].start_us - packets[0].start_us + SLOT_US / 2) / SLOT_US);
}
/* Decode the packet that has just ended, if there is one, and let the drone hear it. */
static void read_packet(void) {
    if (!tones) return;
    double error_us;
    packets[sent].start_us = (int64_t)(tone[0].at / CPU_MHZ);
    const bool decoded = tone_decode(packets[sent].start_us, !(link_uid[3] & 1), packets[sent].data, &error_us);
    assert(decoded && fabs(error_us) < 3);
    drone_hears(packets[sent].data, number_of(sent));
    sent++;
    tones = 0;
}
static void begin_packet(void) {
    read_packet();
    assert(sent < LONGEST && now_us() >= locked_us && capacitor == right_capacitor);
    packets[sent].channel = (unsigned)tuned;
}
static void answer(double *re, double *im, double begin_us) {
    uint8_t data[LORA_BYTES];
    read_packet();
    if (!drone_answers(data)) return;
    last_answer_us = now_us();
    const double first_us = (double)packets[0].start_us;
    add_packet(re, im, RECORDING, first_us + SLOT_US * round((begin_us - first_us) / SLOT_US) + ANSWER_US - begin_us, data);
}

static bool has_sticks(unsigned k) { return !(packets[k].data[0] & 3); }
static bool arm_high(unsigned k) { return has_sticks(k) && packets[k].data[6] & 0x80; }
static bool is_near(unsigned us, unsigned wanted) { return us + 1 >= wanted && us <= wanted + 1; }

/* Every packet has to be in its slot, on the channel of the hop, at the weakest level, and with the last command. */
static void check_packets(void) {
    uint8_t sequence[ELRS_HOPS];
    uint16_t us[ELRS_CHANNELS] = {0};
    elrs_hop_sequence(link_uid, sequence);
    unsigned last = 0; /* command */
    bool high = false, cut = false;
    for (unsigned k = 0; k < sent; k++) {
        const int64_t start_us = packets[k].start_us;
        const unsigned n = number_of(k), index = n / 4 % ELRS_HOPS;
        const uint8_t *data = packets[k].data;
        assert(llabs(start_us - packets[0].start_us - (int64_t)n * SLOT_US) <= BENCH_LATEST_US && (!n || n % 16));
        assert(packets[k].channel == sequence[index] && packets[k].channel >= BENCH_LOWEST_CHANNEL);
        assert(elrs_check(data, link_uid, 4) == (has_sticks(k) ? (int)(n % 4) + 1 : 0));
        while (last + 1 < given && commands[last + 1].at_us <= start_us) last++;
        const bench_controls_t c = commands[last].controls;
        const bool over = start_us > ended_us + SLOT_US;
        if (high && (over || !c.arm)) assert(has_sticks(k)); /* the very next packet disarms */
        if (!has_sticks(k)) continue;
        elrs_channels(data, (uint8_t)n, 16, false, us);
        assert(is_near(us[4], arm_high(k) ? 2000 : 1000) && (!arm_high(k) || c.arm));
        cut = (cut || (high && !arm_high(k))) && (c.arm || c.throttle != 1000);
        high = arm_high(k);
        if (over) assert(!high && is_near(us[0], 1500) && is_near(us[1], 1500) && is_near(us[2], 1000) && is_near(us[3], 1500));
        if (start_us > ended_us - SLOT_US) continue;
        assert(is_near(us[0], c.roll) && is_near(us[1], c.pitch) && is_near(us[3], c.yaw));
        assert(is_near(us[2], cut || (c.arm && !high) ? 1000 : c.throttle));
    }
    assert(!sent || attenuation == WEAKEST);
}

static void open_session(void) {
    memset(&script, 0, sizeof(script));
    memset(&app, 0, sizeof(app));
    drone_begin();
    script.flights = 1;
    script.fly_us = 3000000;
    script.rest_us = 200000;
    script.end_us = NEVER;
}
static void run_session(void) {
    sent = given = tones = drift = 0;
    output_size = 0;
    button_pressed = false;
    serial_port = BURST_SERIAL_USB;
    ended_us = last_answer_us = 0;
    app.controls = bench_idle;
    app.next_us = now_us() + PREPARE_US + TUNING_CHANNELS * TUNE_US + 20000;
    host_sends = host;
    add_answer = answer;
    packet_begins = begin_packet;
    const char *error = drive_run(link_uid, LIMIT);
    read_packet();
    output[output_size] = 0;
    if (script.end == SILENT_APP) ended_us = commands[given - 1].at_us + 280000;
    if (script.end == LOST_DRONE) ended_us = last_answer_us + 1000000;
    if (script.end == FAILSAFE) ended_us = last_answer_us + RECORD_US + DECODE_US;
    assert(!error && ended_us && !path_open && !watchdog_on && rx_ready && gain_mode == GAIN_AUTO);
    unsigned counted = 0;
    const int fields = sscanf(strstr(output, "BEND "), "BEND %u", &counted);
    assert(fields == 1 && counted == sent && !strncmp(output, "DRIVE65 READY 1\n", 16));
    check_packets();
}
/* From what ended the session to the end of the last packet. */
static int64_t still_sending_us(void) { return packets[sent - 1].start_us + LORA_TX_US - ended_us; }
static int64_t arm_high_us(void) {
    int64_t us = 0;
    bool high = false; /* a packet without sticks changes nothing */
    for (unsigned k = 1; k < sent; k++) {
        if (has_sticks(k - 1)) high = arm_high(k - 1);
        if (high) us += packets[k].start_us - packets[k - 1].start_us;
    }
    return us;
}

static void two_flights(void) {
    open_session();
    script.flights = 2;
    run_session();
    assert(app.flights == 2 && !app.refusals && drone.arm_count == 2 && !drone.armed);
    assert(arm_high_us() > 6000000 && arm_high_us() < 10000000);
    assert(strstr(output, "BF ANGL\n") && strstr(output, "BF HOR\n") && strstr(output, "BF AIR\n") &&
           strstr(output, "BF ANGL*\n"));
    assert(still_sending_us() <= SLOT_US);
}
/* The switch goes low before a slot that is due for a sync packet, or for a question to a drone without news of its battery. */
static void the_disarming_packet_goes_first(unsigned slot, int64_t release_us, unsigned type) {
    open_session();
    script.fly_us = 2000000;
    script.release_us = release_us;
    script.rest_us = 500000;
    drone.hides_battery = true;
    run_session();
    unsigned k = sent - 1;
    while (!arm_high(k)) k--;
    assert(number_of(k + 1) % SYNC_SLOTS == slot && drone.arm_count == 1);
    bool comes_later = false;
    for (; k < sent; k++) comes_later |= number_of(k) % 16 == slot && (packets[k].data[0] & 3) == type;
    assert(comes_later);
}
/* The app moves AUX3 to AUX8 in flight, and the drone stays armed. */
static void the_switches_reach_the_drone(void) {
    open_session();
    script.fly_us = 4000000;
    script.moves_switches = true;
    run_session();
    assert(app.flights == 1 && !app.refusals && drone.arm_count == 1);
    static const uint16_t wanted[] = {2000, 1500, 1000, 2000, 1500, 1000};
    for (unsigned i = 0; i < 6; i++) assert(abs(app.heard[i] - wanted[i]) <= 10);
}
static void the_temperature_arrives_at_rest_and_in_flight(void) {
    open_session();
    script.fly_us = 20000000;
    run_session();
    assert(app.flights == 1 && !app.refusals && drone.arm_count == 1 && arm_high_us() > script.fly_us);
    unsigned reports = 0;
    for (const char *at = output; (at = strstr(at, "\nBT 47 23\n")); at++) reports++;
    assert(reports >= 3 && reports <= 5);
}
static void air_mode_stays_armed(void) {
    open_session();
    drone.horizon_unmapped = true;
    run_session();
    assert(app.flights == 1 && !app.refusals && drone.arm_count == 1 && strstr(output, "BF AIR\n"));
}
/* Its answers are found again at once when they come back. */
static void short_silences_of_the_drone_do_not_disarm(void) {
    open_session();
    script.silent_us = 800000;
    script.fly_us = 12000000;
    run_session();
    assert(app.flights == 1 && !app.refusals && drone.arm_count == 1 && arm_high_us() > script.fly_us);
}

/* A refusal lowers arm and keeps the session. */
static void refused_session(const char *reason) {
    char wanted[32];
    snprintf(wanted, sizeof(wanted), " 1 0 0 %s 0\n", reason);
    app.over_us = now_us() + 9000000;
    run_session();
    assert(strstr(output, wanted) && !drone.armed && still_sending_us() <= SLOT_US);
}
static void movement_before_the_drone_confirms_is_refused(void) {
    open_session();
    script.impatient = script.holds_switch = true;
    refused_session("center");
    assert(!app.flights && !arm_high_us());
}
static void a_blocked_drone_is_refused(void) {
    open_session();
    script.holds_switch = true;
    drone.blocked = true;
    refused_session("mode");
    assert(!drone.arm_count && arm_high_us() > 0 && arm_high_us() < 2000000);
}
static void a_drone_that_never_confirms_is_refused(void) {
    open_session();
    script.holds_switch = true;
    drone.stubborn = true;
    refused_session("limit");
    assert(!drone.arm_count && llabs(arm_high_us() - 2000000) <= 5 * SLOT_US);
}
/* The switch of the app stays high, and the drone would arm again if the channel did. */
static void a_crash_lowers_arm(void) {
    open_session();
    script.holds_switch = true;
    script.fly_us = HOUR_US;
    script.crash_us = 1500000;
    refused_session("disarm");
    assert(app.flights == 1 && drone.arm_count == 1 && arm_high_us() > 1500000 && arm_high_us() < 5000000);
}

static void every_end_disarms_first(void) {
    for (int end = STOP_LINE; end < ENDS; end++) {
        open_session();
        script.fly_us = HOUR_US;
        script.end = end;
        script.end_us = 1000000 + 100000 * end;
        run_session();
        int64_t last_us = 0;
        for (unsigned k = 0; k < sent; k++)
            if (arm_high(k)) last_us = packets[k].start_us;
        assert(app.flights == 1 && !app.refusals && !drone.armed && drone.arm_count == 1);
        assert(llabs(last_us - ended_us) <= 5 * SLOT_US);
        assert(packets[sent - 1].start_us - last_us > 200000 && still_sending_us() <= BENCH_DISARM_US + 2 * SLOT_US);
    }
}

/* One flight for each switch of the app, and none that ends before the app lowers it. */
static void a_healthy_link_stays_armed(double loss, int64_t fly_us) {
    open_session();
    drone.loss = loss;
    script.jitters = true;
    script.fly_us = fly_us;
    run_session();
    assert(app.flights == 1 && drone.arm_count == 1 && !drone.armed);
    assert(app.over_us - app.low_until_us == script.rest_us && still_sending_us() <= SLOT_US);
    assert(arm_high_us() > fly_us);
    printf("OK flight of %d s with a late app and %.0f %% of the packets lost, %u refusals before it\n",
           (int)(fly_us / 1000000), 100 * loss, app.refusals);
}

int main(void) {
    for (unsigned parity = 0; parity < 2; parity++) {
        link_uid[3] ^= 1; /* for the other direction of the chirps */
        two_flights();
    }
    every_end_disarms_first();
    the_disarming_packet_goes_first(1, -1000, 2);
    the_disarming_packet_goes_first(10, 10 * SLOT_US - 3000, 1);
    the_switches_reach_the_drone();
    the_temperature_arrives_at_rest_and_in_flight();
    air_mode_stays_armed();
    short_silences_of_the_drone_do_not_disarm();
    movement_before_the_drone_confirms_is_refused();
    a_blocked_drone_is_refused();
    a_drone_that_never_confirms_is_refused();
    a_crash_lowers_arm();
    a_healthy_link_stays_armed(.1, 10000000);
    a_healthy_link_stays_armed(.2, 20000000);
    puts("OK DRIVE65 sessions: arms with a switch, sticks free while armed, every refusal and every end disarms");
}

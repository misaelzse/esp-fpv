/* Random DRIVE65 sessions. An observer that knows only the commands of the app, the lines of the board and the packets on the
 * air checks each packet: when arm may be high, and when throttle may be up. At the end, more than an hour armed. */
#include "packet_board.h"
#include "simulated_drone.h"

#define SESSIONS  600
#define LIMIT     1600
#define ENDS      7
#define LATE_US   4000 /* from what the board hears to the next packet */
#define SILENT_US 280000
#define NEVER     INT64_MAX

static struct {
    bench_controls_t controls;
    unsigned number;
    int64_t next_us, end_us;
    bool steady; /* one long flight, with pauses. Otherwise anything may come */
    char reason[16];
} app;
static struct {
    int64_t command_us, asked_us, high_us; /* the last command, the first of those with arm, the last packet with arm */
    int64_t end_us;
    bool may_not_arm;     /* until a command without arm */
    bool confirmed, high; /* the drone is armed, by its last mode. Arm in the last packet with sticks */
    unsigned armed_packets, raised_packets;
    size_t read;
} seen;

static bool chance(double share) { return drand48() < share; }
static unsigned between(unsigned low, unsigned high) { return low + (unsigned)(drand48() * (high - low + 1)); }

static bool has(const uint16_t us[ELRS_CHANNELS], bench_controls_t c) {
    return abs(us[0] - c.roll) < 2 && abs(us[1] - c.pitch) < 2 && abs(us[2] - c.throttle) < 2 && abs(us[3] - c.yaw) < 2;
}
static void hear_packet(const uint8_t data[LORA_BYTES], int64_t start_us) {
    const unsigned number = (unsigned)((start_us - first_packet_us + 2000) / 4000);
    const bool over = (seen.end_us && start_us > seen.end_us) || start_us - seen.command_us > SILENT_US + LATE_US;
    assert(!over || start_us - seen.high_us <= BENCH_DISARM_US + LATE_US || start_us - seen.end_us <= LATE_US);
    if (data[0] & 3) {
        assert(!seen.high || (app.controls.arm && !over));
        drone_hears(data, number);
        return;
    }
    uint16_t us[ELRS_CHANNELS] = {0};
    elrs_channels(data, (uint8_t)number, 16, false, us);
    const bool high = us[4] > 1500, at_rest = has(us, bench_idle);
    if (high) {
        assert(!over && app.controls.arm && !seen.may_not_arm);
        assert(seen.command_us - seen.asked_us >= 300000 && has(us, seen.confirmed ? app.controls : bench_idle));
        seen.armed_packets++;
        seen.high_us = start_us;
    }
    assert(!over || at_rest);
    assert(us[2] <= LIMIT + 1 && (us[2] <= 1001 || high || !drone.armed));
    seen.raised_packets += us[2] > 1001;
    seen.high = high;
    drone_hears(data, number);
}

/* What the board has written since the last time. */
static void read_lines(void) {
    output[output_size] = 0;
    for (const char *line = output + seen.read, *next; (next = strchr(line, '\n')); line = next + 1) {
        unsigned asking;
        if (sscanf(line, "BA2 %*u %*u %u %*u %15s", &asking, app.reason) == 2) {
            if (app.controls.arm && !asking) seen.may_not_arm = true;
        } else if (!strncmp(line, "BF ", 3) && seen.high && app.controls.arm) {
            const bool disarmed = strcspn(line, "*!?") < (size_t)(next - line);
            if (disarmed && seen.confirmed) seen.may_not_arm = true;
            else if (!strncmp(line, "BF ANGL\n", 8)) seen.confirmed = true;
        }
    }
    seen.read = output_size;
    if (output_size > sizeof(output) / 2) seen.read = output_size = 0;
}

static bench_controls_t moved_sticks(void) {
    return (bench_controls_t){(uint16_t)between(1000, 2000), (uint16_t)between(1000, 2000), (uint16_t)between(1000, 2000),
                              (uint16_t)between(1000, LIMIT), chance(.3), false};
}
/* Mostly what gets as far as a flight, so that there is something to go wrong. */
static void choose_controls(void) {
    const bool armed = !strcmp(app.reason, "armed"), ready = armed || !strcmp(app.reason, "ready");
    const bool arm = app.controls.arm;
    app.controls = (armed && arm) || (!app.steady && chance(.05)) ? moved_sticks() : bench_idle;
    app.controls.arm = app.steady ? ready : arm ? !chance(ready ? .005 : .3) : chance(ready ? .3 : .01);
}
static unsigned pause_us(void) {
    if (app.steady) return app.number % 25 ? 40000 : 40000 + between(0, 170000);
    return chance(.02) ? between(100000, 290000) : between(2000, 60000);
}
static int write_command(char *line, size_t size) {
    const int64_t now = now_us();
    if (seen.command_us && now - seen.command_us >= SILENT_US) seen.end_us = now;
    choose_controls();
    const bench_controls_t c = app.controls;
    if (!c.arm) seen.asked_us = 0, seen.may_not_arm = seen.confirmed = false;
    else if (!seen.asked_us) seen.asked_us = now;
    seen.command_us = now;
    app.next_us = now + pause_us();
    app.number = app.number % 99999 + 1;
    return snprintf(line, size, "B2 %05u %u %u %u %u %u %u", app.number, c.roll, c.pitch, c.yaw, c.throttle, c.horizon,
                    c.arm) > 0;
}
/* The drone may miss everything from here on, and stay armed until the next session. */
static int end_session(char *line, size_t size) {
    static unsigned turn;
    seen.end_us = now_us();
    app.next_us = NEVER;
    if (chance(.3)) drone.loss = 1;
    switch (turn++ % ENDS) {
        case 0: return snprintf(line, size, "STOP") > 0;
        case 1: return -1;
        case 2: return snprintf(line, size, "B2 %05u 1500 1500 1500 1000 0 1", app.number) > 0;
        case 3: return snprintf(line, size, "B2 %05u 1500 1500 1500 %u 0 1", app.number + 1, LIMIT + 1) > 0;
        case 4: seen.end_us = 0; return 0; /* SILENT_US later */
        case 5: serial_port = BURST_SERIAL_UART; return snprintf(line, size, "CONTROLS?") > 0;
        default: button_pressed = true, seen.end_us += LATE_US; return 0; /* the board looks at it before the next packet */
    }
}
static int host(char *line, size_t size) {
    read_lines();
    if (now_us() < app.next_us) return 0;
    return now_us() >= app.end_us ? end_session(line, size) : write_command(line, size);
}

static void run_session(int64_t length_us) {
    app.controls = bench_idle;
    app.number = 0;
    app.reason[0] = 0;
    memset(&seen, 0, sizeof(seen));
    output_size = 0;
    first_packet_us = 0;
    button_pressed = false;
    serial_port = BURST_SERIAL_USB;
    app.next_us = now_us() + PREPARE_US + TUNING_CHANNELS * TUNE_US + 20000;
    app.end_us = app.next_us + length_us;
    const char *error = drive_run(link_uid, LIMIT);
    assert(!error && !seen.high);
}

static void random_sessions(void) {
    unsigned armed = 0, raised = 0, still_armed = 0;
    for (unsigned i = 0; i < SESSIONS; i++) {
        link_uid[3] ^= 1;
        if (chance(.5)) drone_begin();
        still_armed += drone.armed;
        drone.loss = .3 * drand48();
        drone.blocked = chance(.1);
        drone.crashed = false;
        run_session(between(1000000, 20000000));
        armed += seen.armed_packets;
        raised += seen.raised_packets;
    }
    assert(armed > 100000 && raised > 10000 && still_armed > 10);
    printf("OK %u random sessions, %u packets with arm, %u with throttle, %u began with an armed drone\n", SESSIONS, armed,
           raised, still_armed);
}
/* Longer than the numbers of the commands last. */
static void more_than_an_hour_armed(void) {
    drone_begin();
    drone.loss = .1;
    drone.hides_battery = true;
    app.steady = true;
    run_session(5000000000);
    assert(drone.arm_count == 1 && app.number < 30000 && seen.armed_packets > 900000);
    puts("OK 83 minutes armed with 10 % of the packets lost");
}

int main(void) {
    packet_leaves = hear_packet;
    drone_answer = drone_answers;
    host_sends = host;
    random_sessions();
    more_than_an_hour_armed();
}

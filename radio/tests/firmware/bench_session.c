/* Runs whole control sessions on the simulated board: when they transmit, what, and when they fall silent. */
#include "session_board.h"
#include "bench_radio.h"
#include "tone_decoder.h"

#define SLOT_US      4000
#define HOST_STEP_US 60000
#define ANSWER_US    (-151) /* the drone's clock, compared with the slot */
#define LONGEST      4000   /* packets in a session */
#define NEVER        INT64_MAX
#define WEAKEST      127    /* quarters of a dB */

/* What happens in a session. Times count from the moment that the host opens it. */
static struct {
    bool drone; /* answers */
    bench_controls_t controls;
    int64_t controls_from_us, arm_from_us, drift_from_us;
    int64_t end_us;
    enum { STOP_LINE, SILENT_HOST, BUTTON, PULLED_CABLE, HIGH_THROTTLE } end;
} script;
static int64_t opened_us, host_next_us, last_line_us, ended_us;
static unsigned host_lines;

static struct {
    int64_t start_us;
    unsigned channel;
    uint8_t data[LORA_BYTES];
} packets[LONGEST];
static unsigned sent;
static bool drone_armed;

/* Returns whether the host has a line for the board. */
static bool host(char *line, size_t size) {
    const int64_t at_us = now_us() - opened_us;
    const bool over = at_us >= script.end_us;
    if (at_us >= script.drift_from_us) drift = 3;
    if (over && !ended_us && script.end == BUTTON) button_pressed = true, ended_us = now_us();
    if (over && !ended_us && script.end == PULLED_CABLE) cable_pulled = true, ended_us = now_us();
    if (now_us() < host_next_us || (over && script.end == SILENT_HOST)) return false;
    host_next_us += HOST_STEP_US;
    if (over && !ended_us) ended_us = now_us();
    if (over && script.end == STOP_LINE) {
        snprintf(line, size, "STOP");
        return true;
    }
    const bench_controls_t c = at_us >= script.controls_from_us ? script.controls : bench_idle;
    const unsigned throttle = over && script.end == HIGH_THROTTLE ? 1194 : c.throttle;
    snprintf(line, size, "B2 %05u %u %u %u %u %u %u", ++host_lines, c.roll, c.pitch, c.yaw, throttle, c.horizon,
             at_us >= script.arm_from_us);
    last_line_us = now_us();
    return true;
}

/* Decode the packet that has just ended, if there is one. */
static void read_packet(void) {
    if (!tones) return;
    double error_us;
    const int64_t due_us = (int64_t)(tone[0].at / CPU_MHZ);
    const bool decoded = tone_decode(due_us, !(link_uid[3] & 1), packets[sent].data, &error_us);
    assert(decoded && fabs(error_us) < 3);
    drone_armed = (packets[sent].data[0] & 3) == 0 && (packets[sent].data[6] & 0x80);
    packets[sent].start_us = due_us;
    sent++;
    tones = 0;
}
static void begin_packet(void) {
    read_packet();
    assert(sent < LONGEST && now_us() >= locked_us && capacitor == right_capacitor);
    packets[sent].channel = (unsigned)tuned;
}

/* The drone answers with its link, its mode in two pieces, and its battery in three. */
static void answer(double *re, double *im, double begin_us) {
    static unsigned turn;
    if (!script.drone) return;
    read_packet();
    uint8_t data[LORA_BYTES] = {3, 1, 52, 128, 93, 4};
    uint8_t mode[10] = {0xea, 8, 0x21, 'A', 'N', 'G', 'L', '*'}, battery[15] = {0xea, 10, 8, 0, 38, 0, 17, 0, 0, 119, 80};
    if (drone_armed) mode[1] = 7, mode[7] = 0, mode[8] = bench_crc8(mode + 2, 6);
    else mode[9] = bench_crc8(mode + 2, 7);
    battery[11] = bench_crc8(battery + 2, 9);
    const unsigned piece = turn++ % 6;
    if (piece) {
        const bool is_mode = piece < 3;
        const unsigned at = is_mode ? piece - 1 : piece - 3, last = is_mode ? 1 : 2;
        data[1] = (uint8_t)(2 | (at == last ? 0 : at + 1) << 2);
        memcpy(data + 2, (is_mode ? mode : battery) + 5 * at, 5);
    }
    finish_packet(data, 0);
    const double due_us = (double)packets[0].start_us + SLOT_US * round((begin_us - (double)packets[0].start_us) / SLOT_US);
    add_packet(re, im, RECORDING, due_us + ANSWER_US - begin_us, data);
}

/* Ten bits of the packet round a pulse length. */
static bool is_near(unsigned us, unsigned wanted) { return us + 1 >= wanted && us <= wanted + 1; }
static bool aux1_high(unsigned k) { return (packets[k].data[0] & 3) == 0 && packets[k].data[6] & 0x80; }

/* Every packet has to be in its slot, on the channel of the hop, at the weakest level, and with what the host sent. */
static void check_packets(void) {
    uint8_t sequence[ELRS_HOPS];
    elrs_hop_sequence(link_uid, sequence);
    for (unsigned k = 0; k < sent; k++) {
        const int64_t since_us = packets[k].start_us - packets[0].start_us;
        const unsigned n = (unsigned)((since_us + SLOT_US / 2) / SLOT_US), index = n / 4 % ELRS_HOPS;
        const uint8_t *data = packets[k].data;
        assert(llabs(since_us - (int64_t)n * SLOT_US) <= BENCH_LATEST_US && (!n || n % 16));
        assert(packets[k].channel == sequence[index] && packets[k].channel >= 2 && packets[k].channel < 80);
        const int slot = elrs_check(data, link_uid, 4);
        if ((data[0] & 3) == 2) {
            assert(packets[k].channel == ELRS_SYNC_CHANNEL && data[1] == index && data[2] == (uint8_t)n && !slot);
        } else if ((data[0] & 3) == 0) {
            uint16_t us[ELRS_CHANNELS] = {0};
            assert(slot == (int)(n % 4) + 1);
            elrs_channels(data, (uint8_t)n, 16, false, us);
            assert(is_near(us[0], 1500) || is_near(us[0], script.controls.roll));
            assert(us[2] <= 1000 || is_near(us[2], script.controls.throttle));
        }
    }
    assert(!sent || attenuation == WEAKEST);
}

static void run_session(void) {
    sent = tones = host_lines = drift = searches = 0;
    output_size = 0;
    button_pressed = cable_pulled = drone_armed = false;
    ended_us = 0;
    last_line_us = opened_us = now_us();
    host_next_us = opened_us + PREPARE_US + TUNING_CHANNELS * TUNE_US + 20000;
    host_sends = host;
    add_answer = answer;
    packet_begins = begin_packet;
    const char *error = bench_run(link_uid);
    read_packet();
    assert(script.drift_from_us != NEVER || searches == TUNING_CHANNELS);
    assert(!error && !path_open && !watchdog_on && rx_ready && gain_mode == GAIN_AUTO);
    unsigned counted = 0;
    const int fields = sscanf(strstr(output, "BEND "), "BEND %u", &counted);
    assert(fields == 1 && counted == sent && !strncmp(output, "BENCH65 READY 2\n", 16));
    check_packets();
}
/* From what ended the session to the end of the last packet. */
static int64_t still_sending_us(void) { return packets[sent - 1].start_us + LORA_TX_US - ended_us; }

static void open_session(int64_t end_us, int end) {
    memset(&script, 0, sizeof(script));
    script.controls = bench_idle;
    script.arm_from_us = script.drift_from_us = NEVER;
    script.end_us = end_us;
    script.end = end;
}

static void silent_without_controls(void) {
    open_session(0, SILENT_HOST);
    run_session();
    assert(!sent && strstr(output, "BEND 0 0 0 0 0\n"));
}
static void every_end_is_silence(void) {
    for (int end = STOP_LINE; end <= HIGH_THROTTLE; end++) {
        open_session(1200000, end);
        run_session();
        if (end == SILENT_HOST) ended_us = last_line_us + 280000;
        assert(sent > 200 && still_sending_us() <= SLOT_US);
    }
}
static void controls_reach_the_drone(void) {
    open_session(4000000, STOP_LINE);
    script.drone = true;
    script.controls = (bench_controls_t){1700, 1300, 1300, 1193, true, false};
    script.controls_from_us = 2000000;
    run_session();
    unsigned moved = 0;
    for (unsigned k = 0; k < sent; k++) {
        uint16_t us[ELRS_CHANNELS] = {0};
        if ((packets[k].data[0] & 3) != 0) continue;
        elrs_channels(packets[k].data, 0, 16, false, us);
        moved += is_near(us[0], 1700) && is_near(us[1], 1300) && is_near(us[3], 1300);
    }
    assert(moved > 300 && still_sending_us() <= SLOT_US);
    assert(strstr(output, "BF ANGL*\n") && strstr(output, "BB 38 17 119 80\n") && strstr(output, " 52 0 93 4 1\n"));
}
static void a_stop_disarms_first(void) {
    open_session(4000000, STOP_LINE);
    script.drone = true;
    script.arm_from_us = 2000000;
    run_session();
    int64_t first_us = 0, last_us = 0;
    for (unsigned k = 0; k < sent; k++) {
        if (!aux1_high(k)) continue;
        if (!first_us) first_us = packets[k].start_us;
        last_us = packets[k].start_us;
    }
    assert(first_us - opened_us >= 2700000 && last_us <= ended_us + SLOT_US);
    assert(still_sending_us() > 200000 && still_sending_us() <= 240000 + 2 * SLOT_US);
}
static void arming_has_a_limit(void) {
    open_session(7000000, STOP_LINE);
    script.drone = true;
    script.arm_from_us = 2000000;
    run_session();
    int64_t first_us = 0, last_us = 0;
    for (unsigned k = 0; k < sent; k++) {
        if (!aux1_high(k)) continue;
        if (!first_us) first_us = packets[k].start_us;
        last_us = packets[k].start_us;
    }
    assert(first_us && last_us - first_us > 1500000 && last_us - first_us <= 2000000 + SLOT_US);
    assert(still_sending_us() <= SLOT_US);
}
static void a_channel_that_drifted_is_tuned_again(void) {
    open_session(1500000, STOP_LINE);
    script.drift_from_us = 700000;
    run_session();
    assert(searches > TUNING_CHANNELS + 20 && sent > 250);
}

int main(void) {
    for (unsigned parity = 0; parity < 2; parity++) {
        link_uid[3] ^= 1;
        silent_without_controls();
        every_end_is_silence();
        controls_reach_the_drone();
        a_stop_disarms_first();
        arming_has_a_limit();
        a_channel_that_drifted_is_tuned_again();
    }
    printf("OK sessions: silent without controls and after every end, for both directions of the chirps\n");
}

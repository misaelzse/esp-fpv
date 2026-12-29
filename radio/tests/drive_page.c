/* The board and the drone for drive_page.mjs, which plays the page: the rules, answers and reports of DRIVE65 and a
 * simulated drone, with the packets passed on by hand instead of by radio.
 *
 * Takes one order per line. Prints what the board sends over USB, and a dot at the end of each order.
 *   10000           this many microseconds pass
 *   >B2 00001 ...   the page sends this line
 *   !silent 1       changes the board or the drone
 *   ?AUX            eight PWM values recovered by the simulated receiver, including arm and mode
 *   ?               ARMED or DISARMED, what the drone really is */
#include "session_board.h"
#include "bench_radio.h"
#include "simulated_drone.h"

#define SLOT_US 4000

static bench_state_t board;
static int64_t now, until, disarm_until;
static unsigned slot, answers;
static bool powerless, ended;

static void answer_slot(void) {
    uint8_t data[LORA_BYTES];
    if (!drone_answers(data)) return;
    const enum bench_reading kind = bench_accept(&board.tlm, link_uid, data, now);
    if (powerless) board.tlm.batteries = 0;
    if (kind) bench_report(&elrs_rx, ++answers, &board.tlm, kind);
}
static void sticks_slot(void) {
    uint8_t data[LORA_BYTES];
    drive_sticks(&board, link_uid, (uint8_t)slot, data);
    drone_hears(data, slot);
    if (board.armed_request) disarm_until = now + BENCH_DISARM_US;
}
static void pass_slot(void) {
    now += SLOT_US;
    if (!board.stopped) drive_watch(&board, now, button_pressed);
    if (board.stopped && !ended) reply("BEND 0 0 0 0 0\n");
    ended = board.stopped;
    if (!board.sequence || (ended && now >= disarm_until)) return;
    if (slot % BENCH_ANSWER_RATIO) sticks_slot();
    else if (!ended) answer_slot();
    slot++;
}

static void usb(const char *text) {
    char line[64];
    if (board.stopped || !drive_line(&board, text, now)) return;
    drive_ack(&board, now, line);
    reply(line);
}
static void change(const char *text) {
    char name[16];
    double value;
    const int fields = sscanf(text, "%15s %lf", name, &value);
    assert(fields == 2);
    if (!strcmp(name, "loss")) drone.loss = value;
    else if (!strcmp(name, "silent")) drone.silent = value;
    else if (!strcmp(name, "blocked")) drone.blocked = value;
    else if (!strcmp(name, "stubborn")) drone.stubborn = value;
    else if (!strcmp(name, "crashed")) drone.crashed = value;
    else if (!strcmp(name, "failsafe")) drone.failsafe = value;
    else if (!strcmp(name, "powerless")) powerless = value;
    else if (!strcmp(name, "button")) button_pressed = value;
    else assert(!"unknown change");
}
static void obey(const char *order) {
    if (*order == '>') usb(order + 1);
    else if (*order == '!') change(order + 1);
    else if (!strcmp(order, "?AUX")) {
        char values[64];
        const uint16_t *c = drone.channels + 4;
        snprintf(values, sizeof(values), "%u %u %u %u %u %u %u %u\n",
                 c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7]);
        reply(values);
    }
    else if (*order == '?') reply(drone.armed ? "ARMED\n" : "DISARMED\n");
    else for (until += atoll(order); now + SLOT_US <= until;) pass_slot();
}

int main(int count, char **arguments) {
    assert(count == 2);
    board.request = bench_idle;
    board.highest_throttle = drive_limit(arguments[1]);
    assert(board.highest_throttle);
    drone_begin();
    char order[96];
    while (fgets(order, sizeof(order), stdin)) {
        order[strcspn(order, "\n")] = 0;
        output_size = output[0] = 0;
        obey(order);
        printf("%s.\n", output);
        fflush(stdout);
    }
}

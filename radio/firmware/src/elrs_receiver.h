/* ELRSRX: a standalone ExpressLRS 3.x receiver for 250 Hz links. Included by receiver.c.
 *
 *   ELRSRX <seconds>    follow the transmitter whose UID is stored (elrs_uid.h)
 *   ELRSPAIR <seconds>  learn and store the UID of the transmitter that is on, then follow it (elrs_pair.h)
 *
 * The board has one core, so it records part of a packet, decodes it and moves to the next channel,
 * which takes about 10 ms. It then receives the next packet it can still reach, about one in three.
 *
 * Any packet on the sync channel gives the time and the place within a hop, but three places in the
 * sequence use that channel, so each is tried on the following hops. The packet counter, which tells
 * which switch a packet carries, comes with a sync packet. The outputs start once every switch has
 * been heard. Replies, one line each:
 *   BOOT <esp_reset_reason_t>, at the start of a run
 *   PAIR when pairing begins, also with the BOOT button, and PAIRED when the UID is stored
 *   A second press while a pairing attempt is already running is ignored, not restarted.
 *   The onboard blue LED (GPIO8) blinks fast while a pairing attempt runs, and flashes once every
 *   few seconds otherwise.
 *   LOCK <ms since the search began>
 *   P <time us> <counter or -1> <hop index> <roll> <pitch> <throttle> <yaw> <AUX1> ... <AUX5> <data>
 *   RXEND <tried> <received> <recordings failed> <locks> <longest cycle us>
 *
 * It also runs by itself after power-up and whenever USB has been quiet for ten seconds, and without a
 * stored UID it waits for the button. Any input then goes to the command parser and ends the run. */
#include "esp_system.h"
#include "elrs_link.h"
#include "elrs_uid.h"
#include "elrs_identify.h"
#include "lora_track.h"
#include "pair_button.h"
#include "pair_led.h"
#include "servo_output.h"
#include "crsf_output.h"
#include "esp_heap_caps.h"
#include "hal/wdt_hal.h"
#include "soc/rtc.h"

#define RX_TIME_ONE     512 /* units per microsecond, the same as in lora_track.h */
#define RX_PACKET_TIME  (4000 * RX_TIME_ONE)
#define RX_HOP_PACKETS  4u
#define RX_LISTEN_US    1359 /* from the start of a packet to the recording: 17.25 symbols */
#define RX_SEARCH_US    550  /* from the start of a packet to a recording that holds its preamble and enough data */
/* Two recordings per hop at different phases of the 4 ms packet period. The step must not divide the
 * 1.28 s between visits to the sync channel, or every visit would repeat the same phases. */
#define RX_SEARCH_STEP_US 10300
#define RX_GLIMPSE_US   4000000
#define RX_PREPARE_US   100
#define RX_TUNE_US      950
#define RX_LOST_US      1500000
#define RX_CLOCK_STEP   (4 * RX_TIME_ONE)
#define RX_PACE_STEPS   32
#define RX_PACE_LIMIT   (RX_PACKET_TIME / 10000) /* 100 ppm */
#define RX_PLACE_ROUNDS 4u
#define RX_CONFIRM_TRIES 5u
#define RX_CONFIRM_HITS  3u
/* The ADC also shows a strong signal half its sampling rate away, which is 8 channels. */
#define RX_GHOST        8
#define RX_PLACES       (3 * ELRS_HOPS / 80)
#define RX_POOR_QUALITY (RX_QUALITY_STEP * 255u / 5) /* a wrong place still catches about 5 % of the packets */
#define RX_CENTER_MHZ   2440u
#define RX_FIRST_MHZ    2396u /* channel n is tuned to 2396.4 + n MHz, 4 MHz below its center */
#define RX_HUNG_MS      2000u
#define RX_QUEUE        512u /* a few readings: a longer queue would only make them old */
#define RX_SWITCHES     4u /* AUX2 to AUX5 */
#define RX_SWITCH_US    150000 /* go out of the way to hear a switch again after this long */
#define RX_LOOK_AHEAD   4u
/* Recordings of a sweep: the first 16 of 24 symbols, which can be recorded and filtered in 4 ms. */
#define RX_SWEEP_PAIRS   20480u
#define RX_WHOLE         (2 * LONG_PAIRS)
#define RX_SWEEP_SAMPLES (RX_SWEEP_PAIRS / CHANNEL_DECIMATION)
#define RX_QUALITY_STEP 16u

typedef struct {
    bool pairing;     /* asked for */
    bool pairing_active; /* under way: a new press is ignored, not restarted */
    bool mirror, automatic, counter_known, hybrid, monitor, controls_only;
    uint8_t uid[4], sequence[ELRS_HOPS], counter, index;
    int32_t pace; /* what the transmitter's crystal adds to RX_PACKET_TIME */
    unsigned denominator, tried, received, failed, locks, longest_us, quality;
    unsigned preambles, candidates, places;
    int tuned;                 /* channel, or -1 */
    int64_t packet;            /* start of the packet with this counter, in RX_TIME_ONE */
    int64_t end_us, search_us;
    int64_t switch_heard_us[RX_SWITCHES]; /* 0 for never */
    uint16_t channels[ELRS_CHANNELS];
    iq16_t (*sweep)[RX_SWEEP_SAMPLES]; /* one recording for each packet of a hop */
    char queue[RX_QUEUE];
    unsigned head, tail;
    wdt_hal_context_t watchdog;
} elrs_rx_t;

static elrs_rx_t elrs_rx;

static void rx_send(elrs_rx_t *rx, const char *text) {
    const unsigned size = strlen(text);
    if (RX_QUEUE - (rx->head - rx->tail) < size) return; /* the host is not reading */
    for (unsigned i = 0; i < size; i++) rx->queue[rx->head++ % RX_QUEUE] = text[i];
}
static void rx_pump(elrs_rx_t *rx) {
    const unsigned at = rx->tail % RX_QUEUE;
    unsigned size = rx->head - rx->tail;
    if (size > RX_QUEUE - at) size = RX_QUEUE - at;
    if (size > 63) size = 63; /* a full USB packet would need an empty one after it */
    if (size) rx->tail += burst_serial_try_send(rx->queue + at, size);
}

static void rx_watchdog(elrs_rx_t *rx, bool on) {
    wdt_hal_init(&rx->watchdog, WDT_RWDT, 0, false);
    wdt_hal_write_protect_disable(&rx->watchdog);
    if (on) {
        wdt_hal_config_stage(&rx->watchdog, WDT_STAGE0, rtc_clk_slow_freq_get_hz() / 1000 * RX_HUNG_MS,
                             WDT_STAGE_ACTION_RESET_SYSTEM);
        wdt_hal_enable(&rx->watchdog);
    } else
        wdt_hal_disable(&rx->watchdog);
    wdt_hal_write_protect_enable(&rx->watchdog);
}
/* Also tells whether to go on: not when the run is over, nor when pairing is asked for. */
static bool rx_active(elrs_rx_t *rx) {
    wdt_hal_write_protect_disable(&rx->watchdog);
    wdt_hal_feed(&rx->watchdog);
    wdt_hal_write_protect_enable(&rx->watchdog);
    rx_pump(rx);
    if (!rx->monitor && !rx->pairing_active && pair_button_pressed()) rx->pairing = true;
    pair_led_tick(rx->pairing_active);
    if (rx->pairing || esp_timer_get_time() >= rx->end_us) return false;
    if (rx->automatic) return !burst_serial_waiting();
    if (!burst_serial_stop_requested()) return true;
    /* A search can unwind through a second rx_active() check. Remember the
     * consumed newline, or that check would silently restart the search. */
    rx->end_us = 0;
    return false;
}

static void rx_tune(elrs_rx_t *rx, unsigned channel) {
    if (rx_recalibration_stale() || !rx_ready) {
        frequency_mhz = RX_CENTER_MHZ;
        rx_ready = false;
        prepare_rx();
        rx->tuned = -1;
    }
    if (rx->tuned == (int)channel) return;
    rx->tuned = (int)channel;
    lo_move(RX_FIRST_MHZ + channel, 400);
}

typedef struct {
    const iq16_t *samples;
    unsigned count, peak;
    int64_t start_us;
} rx_record_t;

/* Record a channel at a time in microseconds, or now if that has passed, and keep the first pairs.
 * Without a place for the samples they stay in the recording memory. */
static bool rx_record(elrs_rx_t *rx, unsigned channel, int64_t when_us, unsigned limit, iq16_t *out, rx_record_t *record) {
    long_result_t r;
    /* A reading is longer than one USB packet, so several have to leave in each cycle. */
    rx_pump(rx);
    rx_tune(rx, channel);
    rx_pump(rx);
    const unsigned pairs = hop_record((uint32_t)when_us, &r);
    rx_pump(rx);
    if (!pairs) {
        rx->failed++;
        return false;
    }
    const iq_piece_t pieces[] = {{LONG_LOWER, r.lower_end},
                                 {LONG_UPPER + r.lower_end, LONG_PAIRS - r.lower_end},
                                 {LONG_UPPER, limit - LONG_PAIRS < r.upper_end ? limit - LONG_PAIRS : r.upper_end}};
    if (!out) out = (iq16_t *)LONG_LOWER;
    record->samples = out;
    record->start_us = r.start_us;
    record->count = channel_filter(pieces, 3, rx->mirror, out, &record->peak);
    rx_pump(rx);
    return true;
}

#include "elrs_acquire.h"

static bool rx_all_heard(const elrs_rx_t *rx) {
    for (unsigned i = 0; i < RX_SWITCHES; i++)
        if (!rx->switch_heard_us[i]) return false;
    return true;
}

#include "elrs_sweep.h"

/* Move to the next packet that can be received. One with a switch that is due may be worth a wait. */
static void rx_next(elrs_rx_t *rx) {
    do rx_advance(rx);
    while (!rx_reachable(rx, rx->sequence[rx->index]) || rx_silent(rx) || rx_before_sweep(rx));
    if (!rx->counter_known || rx->hybrid) return;
    const int64_t packet = rx->packet, due = esp_timer_get_time() - RX_SWITCH_US;
    const uint8_t counter = rx->counter, index = rx->index;
    for (unsigned i = 0; i < RX_LOOK_AHEAD; i++, rx_advance(rx)) {
        const unsigned turn = rx_turn(rx->counter);
        if (turn < RX_SWITCHES && rx->switch_heard_us[turn] < due && !rx_silent(rx)) return;
    }
    rx->packet = packet;
    rx->counter = counter;
    rx->index = index;
}

static void rx_output(elrs_rx_t *rx, const uint8_t *d) {
    uint16_t now[ELRS_CHANNELS];
    memcpy(now, rx->channels, sizeof(now));
    elrs_channels(d, rx->counter, rx->denominator, rx->hybrid, now);
    memcpy(rx->channels, now, (rx->counter_known ? ELRS_CHANNELS : 5) * sizeof(now[0]));
    const unsigned turn = rx->hybrid ? d[6] >> 3 & 7u : rx_turn(rx->counter);
    if (rx->counter_known && turn < RX_SWITCHES) rx->switch_heard_us[turn] = esp_timer_get_time();
    if (!rx->monitor && rx_all_heard(rx)) {
        servo_packet(rx->channels);
        crsf_packet(rx->channels, rx->quality * 100 / (RX_QUALITY_STEP * 255));
    }
    char line[128];
    if (rx->controls_only) {
        /* A capture contains only decoded stick positions from the stored
         * link and their sample times. Never include raw frames or hop data.
         * Do not carry an unknown/stale switch value across a loss of lock. */
        const int64_t stamp = esp_timer_get_time();
        int n = snprintf(line, sizeof(line), "C %" PRId64, rx->packet / RX_TIME_ONE);
        for (unsigned i = 0; i < 9; i++) {
            const int64_t seen = i < 5 ? stamp : rx->switch_heard_us[i-5];
            const bool known = i < 5 || (rx->counter_known && seen && stamp - seen <= 500000);
            n += snprintf(line+n, sizeof(line)-n, " %u", known ? (unsigned)rx->channels[i] : 0u);
        }
        snprintf(line+n, sizeof(line)-n, "\n");
        rx_send(rx, line);
        return;
    }
    int size = snprintf(line, sizeof(line), "P %" PRId64 " %d %u", rx->packet / RX_TIME_ONE,
                        rx->counter_known ? rx->counter : -1, rx->index);
    for (unsigned i = 0; i < 9; i++) size += snprintf(line + size, sizeof(line) - size, " %u", rx->channels[i]);
    size += snprintf(line + size, sizeof(line) - size, " ");
    /* Without the first and last bytes, whose checksum identifies the link. */
    for (unsigned i = 1; i < LORA_BYTES - 1; i++) size += snprintf(line + size, sizeof(line) - size, "%02x", d[i]);
    snprintf(line + size, sizeof(line) - size, "\n");
    rx_send(rx, line);
}

/* Receive until the transmitter is lost. Returns false when the run is over. */
static bool rx_follow(elrs_rx_t *rx) {
    int64_t heard = esp_timer_get_time(), cycle = heard;
    rx->quality = RX_QUALITY_STEP * 255u;
    while (heard + RX_LOST_US > esp_timer_get_time()) {
        if (!rx_active(rx)) return false;
        rx_next(rx);
        bool good;
        if (!rx->counter_known && rx->sweep && rx_on_sync_hop(rx, 0))
            good = rx_sweep(rx);
        else {
            lora_frame_t frame;
            rx->tried++;
            const int64_t expected = rx->packet;
            const int slot = rx_packet(rx, rx->sequence[rx->index], &frame);
            rx->packet = rx_clock(rx, expected, rx->packet);
            good = rx_accept(rx, slot, frame.data) != RX_NOTHING;
            rx->received += good;
        }
        const int64_t now = esp_timer_get_time();
        if (now - cycle > rx->longest_us) rx->longest_us = (unsigned)(now - cycle);
        cycle = now;
        rx->quality = rx->quality - rx->quality / RX_QUALITY_STEP + (good ? 255u : 0u);
        if (good && rx->quality >= RX_POOR_QUALITY) heard = now;
    }
    return true;
}

#include "elrs_pair.h"

/* Zero seconds is an automatic run. Without a UID it begins by pairing. Returns an error reply, or NULL. */
typedef enum { RX_STANDARD, RX_FIXTURE, RX_CONTROLS } rx_mode_t;
static const char *rx_run_mode(const uint8_t *uid, unsigned seconds, rx_mode_t mode) {
    const bool monitor = mode != RX_STANDARD;
    elrs_rx_t *rx = &elrs_rx;
    if (monitor && (!seconds || !uid)) return "ERR args\n";
    if (!monitor) {
        if (!servo_begin()) return "ERR servo\n";
        crsf_begin();
    }
    pair_button_begin();
    pair_led_begin();
    memset(rx, 0, sizeof(*rx));
    rx->monitor = monitor;
    rx->controls_only = mode == RX_CONTROLS;
    if (uid) rx_set_uid(rx, uid);
    rx->pairing = !uid;
    rx->automatic = !seconds;
    rx->end_us = seconds ? esp_timer_get_time() + (int64_t)seconds * 1000000 : INT64_MAX;
    rx->tuned = -1;
    lora_track_init();
    rx->sweep = heap_caps_malloc(RX_HOP_PACKETS * sizeof(*rx->sweep), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    rx_watchdog(rx, true);
    char boot[16];
    snprintf(boot, sizeof(boot), "BOOT %u\n", (unsigned)esp_reset_reason());
    rx_send(rx, boot);
    const unsigned old_mhz = frequency_mhz;
    rx_ready = false;
    for (;;) {
        rx->counter_known = false;
        memset(rx->switch_heard_us, 0, sizeof(rx->switch_heard_us));
        rx->denominator = 1;
        rx->search_us = esp_timer_get_time();
        const bool pairing = rx->pairing;
        rx->pairing = false;
        rx->pairing_active = pairing;
        const bool found = pairing ? rx_pair(rx) : rx_find(rx);
        rx->pairing_active = false;
        if (!found) {
            if (!rx_active(rx) && !rx->pairing) break;
            continue;
        }
        char line[40];
        snprintf(line, sizeof(line), "LOCK %u\n", (unsigned)((esp_timer_get_time() - rx->search_us) / 1000));
        rx_send(rx, line);
        rx->locks++;
        if (!rx_follow(rx) && !rx->pairing) break;
    }
    if (!monitor) servo_end();
    rx_watchdog(rx, false);
    heap_caps_free(rx->sweep);
    if (!rx->automatic) {
        const int64_t deadline = esp_timer_get_time() + 500000;
        while (rx->head != rx->tail && esp_timer_get_time() < deadline) rx_pump(rx);
        char line[96];
        if (mode == RX_FIXTURE) {
            snprintf(line, sizeof(line), "HOPSEARCH %u %u %u\n", rx->preambles, rx->candidates, rx->places);
            reply(line);
        }
        snprintf(line, sizeof(line), "RXEND %u %u %u %u %u\n", rx->tried, rx->received, rx->failed, rx->locks,
                 rx->longest_us);
        reply(line);
    }
    memset(rx->uid, 0, sizeof(rx->uid));
    memset(rx->sequence, 0, sizeof(rx->sequence));
    frequency_mhz = old_mhz;
    rx_ready = false;
    prepare_rx();
    return NULL;
}

static const char *rx_run(const uint8_t *uid, unsigned seconds) {
    return rx_run_mode(uid, seconds, RX_STANDARD);
}

static bool elrs_receiver_command(const char *line) {
    unsigned seconds;
    char extra;
    uint8_t uid[4];
    const bool pair = !strncmp(line, "ELRSPAIR ", 9);
    if (!pair && strncmp(line, "ELRSRX ", 7)) return false;
    const char *error;
    if (sscanf(strchr(line, ' '), "%u %c", &seconds, &extra) != 1 || seconds < 1 || seconds > 3600)
        error = "ERR args\n";
    else if (!pair && !elrs_uid_load(uid))
        error = "ERR uid\n";
    else
        error = rx_run(pair ? NULL : uid, seconds);
    if (error) reply(error);
    memset(uid, 0, sizeof(uid));
    return true;
}

static void elrs_receiver_autostart(void) {
#ifdef C3_BENCH_PROFILE
    /* The USB bench must stay idle before and after a passive capture.
     * Only the separate standalone receiver auto-starts PWM and CRSF. */
    return;
#endif
    uint8_t uid[4];
    pair_button_begin();
    if (elrs_uid_load(uid))
        (void)rx_run(uid, 0);
    else
        while (!burst_serial_waiting()) {
            if (pair_button_pressed()) {
                (void)rx_run(NULL, 0);
                break;
            }
            vTaskDelay(1);
        }
    memset(uid, 0, sizeof(uid));
}

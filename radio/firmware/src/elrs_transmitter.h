/* ELRSTX <seconds> [flip [trim_khz]]: act as a 250 Hz ExpressLRS transmitter for the stored link, to find out whether
 * a receiver accepts it. It sends idle controls only: sticks centered, throttle low, AUX1 (arm) off.
 * ELRSDEMO <trim_khz>: 12 second USB bench test. AUX2 low/middle and a 20 percent indicator test.
 * ELRSTXFIXED <seconds> [channel] [flip]: stay on one channel (the sync channel by default) and repeat
 * the same sync packet, with no hop or packet-building timing involved, to check whether a receiver
 * hears anything from the transmitter at all. Included by receiver.c after elrs_receiver.h.
 *
 * Switch the real transmitter off. `flip` reverses the chirps. Any input ends the run. Reply:
 *   TXEND <sent> <syncs sent> <hops> <longest retune us> <longest modulation us>
 *   TXFIXEND <sent>
 *
 * Only the frequency ramps are prepared between packets. The waveform is synthesized during playback.
 */
#include "elrs_link.h"
#include "elrs_packet.h"
#include "lora_playback.h"
#include "lora_peer.h"

#define TX_THROTTLE_LOW 0
#define TX_CENTER       512

/* The C3's downconverter uses the same sign as its DAC in this path. Match rx_set_uid(). */
static bool tx_mirror(const uint8_t uid[4], bool flip) {
    return !(uid[3] & 1) != flip;
}

#include "bench_radio.h"

static void tx_run(const uint8_t uid[4], unsigned seconds, bool flip, int trim_khz, bool demo) {
    static uint8_t sequence[ELRS_HOPS];
    const uint16_t idle[4] = {TX_CENTER, TX_CENTER, TX_THROTTLE_LOW, TX_CENTER};
    tx_stream_t *stream = tx_allocate(tx_mirror(uid, flip), demo ? 11 : 5);
    if (!stream) return;
    elrs_hop_sequence(uid, sequence);
    unsigned sent = 0, syncs = 0, hops = 1, retune_us = 0, modulate_us = 0;
    uint8_t data[LORA_BYTES];

    /* The idle payload repeats every four slots. Prepare it once so that a full
     * 672 us are available for retuning. Slot one is never a retune, even for sync. */
    for (unsigned slot = 0; slot < 4; slot++) {
        elrs_stick_packet(uid, slot, idle, false, data);
        lora_plan(data, LORA_SYNC_ELRS, &stream->plans[slot]);
    }
    if (demo) {
        for (unsigned i = 0; i < 6; i++) {
            elrs_demo_packet(uid, i, data);
            lora_plan(data, LORA_SYNC_ELRS, &stream->plans[5 + i]);
        }
    }
    prepare_rx();
    elrs_rx_t *rx = &elrs_rx; /* only for its watchdog */
    rx_watchdog(rx, true);
    unsigned tuned = sequence[0];
    tx_tune(tuned, trim_khz);
    const uint32_t owner = tx_on();
    const int64_t start = esp_timer_get_time() + 800;
    const unsigned slots = seconds * (1000000 / TX_PACKET_US);
    for (unsigned n = 0; n < slots && !burst_serial_stop_requested(); n++) {
        const int64_t when = start + (int64_t)n * TX_PACKET_US;
        const uint8_t counter = (uint8_t)n, index = (uint8_t)(n / 4 % ELRS_HOPS), channel = sequence[index];
        if (tuned != channel) {
            const int64_t began = esp_timer_get_time();
            tx_off(owner);
            /* Initial calibration is still valid. Move only the PLL in a 672 us inter-packet gap. */
            phy_set_freq(TX_FIRST_MHZ + channel, TX_OFFSET_KHZ + trim_khz);
            rom_pbus_workmode();
            rom_pbus_xpd_tx_off();
            rom_pbus_xpd_rx_on(1);
            (void)tx_on();
            tuned = channel;
            hops++;
            const unsigned took = (unsigned)(esp_timer_get_time() - began);
            if (took > retune_us) retune_us = took;
        }
        /* One sync per visit, followed by ordinary idle packets, including on that channel. */
        const bool sync = channel == ELRS_SYNC_CHANNEL && (n % 4) == 1;
        if (sync) {
            const int64_t began = esp_timer_get_time();
            elrs_sync_packet(uid, index, counter, data);
            lora_plan(data, LORA_SYNC_ELRS, &stream->plans[4]);
            const unsigned took = (unsigned)(esp_timer_get_time() - began);
            if (took > modulate_us) modulate_us = took;
        }
        wdt_hal_write_protect_disable(&rx->watchdog);
        wdt_hal_feed(&rx->watchdog);
        wdt_hal_write_protect_enable(&rx->watchdog);
        if (esp_timer_get_time() >= when) continue; /* keep the time base even if a deadline was missed */
        unsigned plan = sync ? 4 : n % 4;
        if (demo && !sync) {
            const int index_demo = elrs_demo_index(n);
            if (index_demo >= 0) plan = 5 + (unsigned)index_demo;
        }
        tx_send(stream, &stream->plans[plan], when);
        sent++;
        syncs += sync;
    }
    tx_off(owner);
    tx_finish(stream);
    char line[96];
    snprintf(line, sizeof(line), "TXEND %u %u %u %u %u\n", sent, syncs, hops, retune_us, modulate_us);
    reply(line);
}

/* Stays on one channel and repeats the same sync packet, to find out whether anything a receiver can
 * hear comes out of the transmitter at all, with no channel-change or packet-building timing involved.
 * Defaults to the sync channel, which is also where a disconnected ELRS 3.x receiver listens for the
 * 250 Hz rate while scanning. Reply: TXFIXEND <sent>. */
static void tx_fixed_run(const uint8_t uid[4], unsigned seconds, unsigned channel, bool flip) {
    const bool inverted = tx_mirror(uid, flip);
    uint8_t data[LORA_BYTES];
    elrs_sync_packet(uid, 0, 0, data);
    tx_repeat(data, seconds * (1000000 / TX_PACKET_US), channel, inverted, LORA_SYNC_ELRS);
}

/* ELRSTXTONE <seconds> [channel]: bring up the transmit PA with the vendor tone call and hold a
 * continuous carrier, to check whether the transmit path radiates at all. No modulation, no DAC. */
static void tx_tone_run(unsigned seconds, unsigned channel) {
    prepare_rx(); /* calibrates the radio */
    lo_move(TX_FIRST_MHZ + channel, TX_OFFSET_KHZ);
    elrs_rx_t *rx = &elrs_rx;
    rx_watchdog(rx, true);
    esp_phy_wifi_tx_tone(1, tx_wifi_channel(channel), TX_TONE_BACKOFF);
    const int64_t end = esp_timer_get_time() + (int64_t)seconds * 1000000;
    while (!burst_serial_stop_requested() && esp_timer_get_time() < end) {
        wdt_hal_write_protect_disable(&rx->watchdog);
        wdt_hal_feed(&rx->watchdog);
        wdt_hal_write_protect_enable(&rx->watchdog);
        esp_rom_delay_us(2000);
    }
    esp_phy_wifi_tx_tone(0, tx_wifi_channel(channel), TX_TONE_BACKOFF);
    rx_watchdog(rx, false);
    rx_ready = false;
    prepare_rx();
    reply("TXTONEEND\n");
}

static bool elrs_transmitter_tone_command(const char *line) {
    if (strncmp(line, "ELRSTXTONE ", 11)) return false;
    unsigned seconds, channel = ELRS_SYNC_CHANNEL;
    char extra;
    const int fields = sscanf(line + 11, "%u %u %c", &seconds, &channel, &extra);
    if (fields < 1 || fields > 2 || seconds < 1 || seconds > 600 || channel >= 80)
        reply("ERR args\n");
    else
        tx_tone_run(seconds, channel);
    return true;
}

/* Bounded signed crystal correction for this command only. No setting is saved. */
static bool tx_trim(const char *s, int *trim_khz) {
    const bool negative = *s == '-';
    if (negative || *s == '+') s++;
    unsigned count = strspn(s, "0123456789");
    if (!count || count > 3 || s[count]) return false;
    int value = 0;
    while (*s) value = 10 * value + *s++ - '0';
    if (value > 100) return false;
    *trim_khz = negative ? -value : value;
    return true;
}

static bool elrs_transmitter_command(const char *line) {
    if (!strcmp(line, "CONTROLS?")) {
        reply(burst_serial_port() == BURST_SERIAL_USB ? "CONTROLS 1\n" : "ERR usb\n");
        return true;
    }
    if (!strcmp(line, "CONTROLREAD")) {
        uint8_t link[4] = {0};
        if (burst_serial_port() != BURST_SERIAL_USB) reply("ERR usb\n");
        else if (!elrs_uid_load(link)) reply("ERR uid\n");
        else {
            const char *error = rx_run_mode(link, 180, RX_CONTROLS);
            if (error) reply(error);
        }
        memset(link, 0, sizeof(link));
        return true;
    }
    if (!strcmp(line, "BENCH65")) {
        uint8_t uid[4] = {0};
        if (burst_serial_port() != BURST_SERIAL_USB || !elrs_uid_load(uid)) reply("ERR bench\n");
        else bench_run(uid);
        memset(uid, 0, sizeof(uid));
        return true;
    }
    if (elrs_transmitter_tone_command(line)) return true;
    if (lora_peer_command(line)) return true;
    /* Bench only. Both ends use the same invented fixture. Never read or change the
     * stored binding, pair on a button press, or drive PWM or CRSF during this test. */
    const bool monitor = !strcmp(line, "LORAHOPRX");
    int trim_khz = 0;
    if (monitor || !strcmp(line, "LORAHOPTX") || !strncmp(line, "LORAHOPTX ", 10)) {
        static const uint8_t fixture[4] = {0x12, 0x34, 0x56, 0x79};
        if (monitor) {
            const char *error = rx_run_mode(fixture, 9, RX_FIXTURE);
            if (error) reply(error);
        } else if (line[9] && !tx_trim(line + 10, &trim_khz)) {
            reply("ERR args\n");
        } else {
            tx_run(fixture, 8, false, trim_khz, false);
        }
        return true;
    }
    if (!strncmp(line, "ELRSDEMO ", 9)) {
        uint8_t link[4] = {0};
        if (!tx_trim(line + 9, &trim_khz)) reply("ERR args\n");
        else if (!elrs_uid_load(link)) reply("ERR uid\n");
        else tx_run(link, 12, false, trim_khz, true);
        memset(link, 0, sizeof(link));
        return true;
    }
    const bool fixed = !strncmp(line, "ELRSTXFIXED ", 12);
    if (!fixed && strncmp(line, "ELRSTX ", 7)) return false;
    unsigned seconds, flip = 0, channel = ELRS_SYNC_CHANNEL;
    char extra;
    uint8_t uid[4];
    char trim[5];
    const int fields = fixed ? sscanf(line + 12, "%u %u %u %c", &seconds, &channel, &flip, &extra)
                             : sscanf(line + 7, "%u %u %4s %c", &seconds, &flip, trim, &extra);
    if (fields < 1 || fields > 3 || seconds < 1 || seconds > 600 || flip > 1 || channel >= 80 ||
        (!fixed && fields == 3 && !tx_trim(trim, &trim_khz)))
        reply("ERR args\n");
    else if (!elrs_uid_load(uid))
        reply("ERR uid\n");
    else if (fixed)
        tx_fixed_run(uid, seconds, channel, flip);
    else
        tx_run(uid, seconds, flip, trim_khz, false);
    memset(uid, 0, sizeof(uid));
    return true;
}

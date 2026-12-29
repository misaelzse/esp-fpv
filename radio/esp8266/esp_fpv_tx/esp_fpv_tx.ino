/* SPDX-License-Identifier: GPL-3.0-or-later
 * esp-fpv experimental bench transmitter. ESP8266EX, 4 MiB, 160 MHz.
 * Uses the saved ELRS 3.x model only. No over-air binding, raw packet
 * command or armed output. Radio work begins at the first neutral B2.
 */
#include <Arduino.h>
#include <EEPROM.h>
#include <ESP8266WiFi.h>
#include <MD5Builder.h>
#include "bench8266.h"
#define HOT IRAM_ATTR
#include "lora8266.h"
#include "sampler.h"
#include "tx_radio.h"
#if F_CPU != 160000000L
#error "This profile requires 160 MHz"
#endif

static constexpr unsigned SAMPLE_COUNT = 4096;
static constexpr unsigned SLOT_CYCLES = 640000;
static constexpr uint8_t PROFILE_TAG = 0xe3; // Compatible with the earlier ELRS 3.x listening test.
static uint8_t model[4];
static bool paired, session, running;
static uint32_t launch, epoch;
static unsigned slotNo, sent, syncs, misses, captures, replies, consecutiveMiss;
static char line[128];
static size_t length;
static bool invalid;

static int64_t elapsedUs() {
    // Every session ends within 600 s, far before a 32-bit microsecond period.
    return (uint32_t)(micros() - epoch);
}

static void finishSession() {
    tx_finish();
    if (running) {
        gate_off();
        wd_stop();
        sampler_stop();
        WiFi.mode(WIFI_OFF);
    }
    session = running = false;
    Serial.printf("BEND %u %u %u %u %u\n", sent, syncs, misses, captures, replies);
}

static void beginSlots() {
    running = true;
    WiFi.mode(WIFI_STA);
    wifi_station_set_auto_connect(0);
    wifi_station_set_reconnect_policy(false);
    wifi_station_disconnect();
    wifi_set_sleep_type(NONE_SLEEP_T);
    sampler_prepare(4, 4);
    L_mirror = !(model[3] & 1);
    uint32_t speed = sampler_cycles_x100();
    if (speed < 12790 || speed > 12810 || !tx_poll(elapsedUs(), digitalRead(0) == LOW)) {
        finishSession();
        return;
    }
    radio_prepare_tx(L_mirror);
    launch = cycles() + 160000;
    slotNo = consecutiveMiss = 0;
}

static void receiveSlot(unsigned channel, uint32_t target) {
    // Never delay the sync frame in the next slot. A reply is optional.
    if (channel == 41 || channel >= 80) return;
    sampler_tune(channel);
    sampler_window(8);
    uint32_t start = target + 100 * 160;
    if ((int32_t)(start - cycles()) < 0) return;
    const uint32_t ps = xt_rsil(15);
    sampler_record(SAMPLE_COUNT, start);
    xt_wsr_ps(ps);
    sampler_stop();
    captures++;
    if (timeouts) return;
    L_buf = samples;
    L_n = SAMPLE_COUNT;
    lora_pkt_t result = {};
    int32_t pos = 0;
    char feedback[100];
    if (lora_find(&pos, &result) && result.fixed <= 6 &&
            tx_reply(result.p, elapsedUs(), feedback)) {
        replies++;
        Serial.print(feedback);
    }
}

// Reading an answer takes the time of two slots, and of more than four when its start is unclear. Those packets are lost, but
// the radio is not at fault, so they do not count towards the end of a session.
static void skipPassedSlots() {
    while ((int32_t)(launch - cycles()) < 0) {
        launch += SLOT_CYCLES;
        slotNo++;
        misses++;
    }
}

static void tick() {
    if (!tx_poll(elapsedUs(), digitalRead(0) == LOW)) { finishSession(); return; }
    if (!running) {
        if (tx_started()) beginSlots();
        return;
    }
    // Never send a delayed packet in another slot. Let USB and the watchdog
    // run during long waits after a skipped slot.
    if ((int32_t)(launch - cycles()) > 200000) return;
    bench_slot_t slot = {};
    if (!tx_slot(slotNo, elapsedUs(), &slot)) { finishSession(); return; }
    uint32_t target = launch;
    launch += SLOT_CYCLES;
    slotNo++;
    if (slot.receive) {
        receiveSlot(slot.channel, target);
        skipPassedSlots();
        return;
    }
    const uint32_t ps = xt_rsil(15);
    tx_status_t status = radio_send(target, &slot);
    xt_wsr_ps(ps);
    tx_result(status == SLOT_SENT);
    if (status == SLOT_SENT) {
        sent++;
        if (slot.sync) syncs++;
        consecutiveMiss = 0;
    } else {
        misses++;
        if (status == SLOT_FAULT || ++consecutiveMiss >= 4) finishSession();
    }
}

// Local provisioning uses the same existing profile format as the receiver.
// Only the phrase enters over USB. The board reports presence, never the stored ID.
static void provision(const char *phrase) {
    if (!*phrase || strlen(phrase) > 96 || digitalRead(0) != LOW) {
        Serial.println("ERR setup");
        return;
    }
    uint8_t digest[16];
    MD5Builder md5;
    md5.begin();
    md5.add(String("-DMY_BINDING_PHRASE=\"") + phrase + "\"");
    md5.calculate();
    md5.getBytes(digest);
    EEPROM.write(0, PROFILE_TAG);
    for (unsigned i = 0; i < 4; i++) EEPROM.write(i+1, digest[i+2]);
    paired = EEPROM.commit();
    if (paired) memcpy(model, digest+2, 4);
    memset(digest, 0, sizeof(digest));
    Serial.println(paired ? "OK" : "ERR save");
}

static void command() {
    if (session) {
        char reply[64];
        if (invalid || !length || !tx_input(line, elapsedUs(), reply)) finishSession();
        else Serial.print(reply);
        return;
    }
    if (invalid) { Serial.println("ERR line"); return; }
    if (!length) return;
    if (!strcmp(line, "ID?")) Serial.println("ESPFPV 1 ESP8266 TX-BENCH 2");
    else if (!strcmp(line, "ELRSUID?")) Serial.println(paired ? "ELRSUID SET" : "ELRSUID NONE");
    else if (!strncmp(line, "ELRSPHRASE ", 11)) provision(line+11);
    else if (!strcmp(line, "STOP")) Serial.println("STOPPED");
    else if (!strcmp(line, "BENCH65")) {
        if (!paired || !samples || digitalRead(0) == LOW) { Serial.println("ERR bench"); return; }
        sent = syncs = misses = captures = replies = 0;
        epoch = micros();
        tx_reset(model, 0);
        session = true;
        Serial.println("BENCH65 READY 2");
    } else Serial.println("ERR command");
}

void setup() {
    Serial.begin(115200);
    Serial.setDebugOutput(false);
    WiFi.persistent(false);
    WiFi.setAutoReconnect(false);
    WiFi.mode(WIFI_OFF);
    pinMode(0, INPUT_PULLUP);
    EEPROM.begin(8);
    paired = EEPROM.read(0) == PROFILE_TAG;
    if (paired) for (unsigned i = 0; i < 4; i++) model[i] = EEPROM.read(i+1);
    samples = (uint32_t *)malloc(SAMPLE_COUNT * sizeof(*samples));
}

void loop() {
    // Bounded reads prevent a noisy UART from starving a stop or the clock.
    for (unsigned i = 0; i < 128 && Serial.available(); i++) {
        int c = Serial.read();
        if (c == '\r') continue;
        if (c == '\n') {
            line[length] = 0;
            command();
            memset(line, 0, sizeof(line));
            length = 0;
            invalid = false;
        } else if (c < 32 || c > 126 || length >= sizeof(line)-1) {
            invalid = true;
            if (session) finishSession();
        } else line[length++] = (char)c;
    }
    if (session) tick();
}

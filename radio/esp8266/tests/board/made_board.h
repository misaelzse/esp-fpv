/* SPDX-License-Identifier: GPL-3.0-or-later
 * Stands in for the Arduino libraries that the sketch uses, on a simulated cycle counter. */
#pragma once
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <string>

#define F_CPU      160000000L
#define CPU_MHZ    160
#define IRAM_ATTR
#define LOW        0
#define HIGH       1
#define INPUT_PULLUP 2
#define WIFI_OFF   0
#define WIFI_STA   1
#define NONE_SLEEP_T 0

static uint64_t board_cycles;
static void spend_us(double us) { board_cycles += (uint64_t)(us * CPU_MHZ); }
static uint32_t micros() { return (uint32_t)(board_cycles / CPU_MHZ); }
static uint32_t xt_rsil(int) { return 0; }
static void xt_wsr_ps(uint32_t) {}
static void pinMode(int, int) {}
static int digitalRead(int) { return HIGH; }

typedef std::string String;

/* Lines from the computer, and the last one from the board. */
static struct {
    std::string input, last;
    void begin(int) {}
    void setDebugOutput(bool) {}
    int available() { return (int)input.size(); }
    int read() {
        const int c = input[0];
        input.erase(0, 1);
        return c;
    }
    void print(const char *text) { last = text; }
    void println(const char *text) { last = text; }
    template <typename... T> void printf(const char *format, T... values) {
        char line[200];
        snprintf(line, sizeof(line), format, values...);
        last = line;
    }
} Serial;

static struct {
    uint8_t bytes[8];
    void begin(int) {}
    uint8_t read(int at) { return bytes[at]; }
    void write(int at, uint8_t value) { bytes[at] = value; }
    bool commit() { return true; }
} EEPROM;

static struct {
    void mode(int) {}
    void persistent(bool) {}
    void setAutoReconnect(bool) {}
} WiFi;
static void wifi_station_set_auto_connect(int) {}
static void wifi_station_set_reconnect_policy(bool) {}
static void wifi_station_disconnect() {}
static void wifi_set_sleep_type(int) {}

class MD5Builder {
public:
    void begin() {}
    void add(const String &) {}
    void calculate() {}
    void getBytes(uint8_t digest[16]) { memset(digest, 0, 16); }
};

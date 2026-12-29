/* Receive half of the bench protocol. ELRS CRC and nested CRSF checks
 * are shared by the active C3 bench and passive C6 monitor. */
#pragma once
#include "elrs_link.h"
#include <string.h>

/* A link statistic is normally 512 ms apart. A lost sync-channel reply
 * can make the next one arrive 1024 ms later. Require continuous verified
 * telemetry independently of the less frequent statistics. */
#define BENCH_LINK_US       1660000
#define BENCH_RESPONSE_US   350000
#define BENCH_BATTERY_US    2400000

typedef struct {
    unsigned links, data_count, valid_crsf, batteries;
    int64_t link_at, response_at, battery_at;
    unsigned lq, rssi1, rssi2;
    int snr;
    bool model_match, confirm, msp_confirm, request_waiting, request_final;
    bool query_status;
    uint32_t disable_flags;
    uint8_t disable_count;
    uint16_t celsius, load_percent; /* of the flight controller's processor. 0 degrees: not reported */
    int64_t status_at;
    unsigned requests, attempted;
    int64_t query_after;
    unsigned cells, centivolts, power_profile;
    int centiamps;
    bool from_msp;
    int16_t pitch_rad1e4, roll_rad1e4, yaw_rad1e4;
    char mode[9];
    int64_t mode_at, attitude_at;
    uint8_t bytes[65], offset;
    unsigned decivolts, deciamps, mah, percent;
} bench_telemetry_t;

enum bench_reading { BENCH_NONE, BENCH_LINK, BENCH_DATA, BENCH_BATTERY, BENCH_MODE, BENCH_ATTITUDE, BENCH_STATUS };

/* Double-check independent sensor frames. Require a new pair of readings
 * after any transition between unpowered, a single cell and unknown power. */
static void bench_power(bench_telemetry_t *t, int64_t now, unsigned profile) {
    if (profile != t->power_profile || !profile || now - t->battery_at >= BENCH_BATTERY_US)
        t->batteries = 0;
    if (profile && t->batteries < 2) t->batteries++;
    t->power_profile = profile;
    t->battery_at = now;
}

static uint8_t bench_crc8(const uint8_t *p, unsigned len) {
    uint8_t crc = 0;
    for (unsigned i = 0; i < len; i++) {
        crc ^= p[i];
        for (unsigned j = 0; j < 8; j++)
            crc = (uint8_t)(crc & 0x80 ? (crc << 1) ^ 0xd5 : crc << 1);
    }
    return crc;
}

/* Only use a battery after both the ELRS packet CRC and the enclosed CRSF
 * checksum validate. Do not infer power or armed state from an RC request. */
static bool bench_crsf(bench_telemetry_t *t, int64_t now) {
    const uint8_t *p = t->bytes;
    const unsigned size = p[1] + 2u;
    if ((p[0] != 0xea && p[0] != 0xc8 && p[0] != 0xec && p[0] != 0) ||
        size > t->offset || size < 4 || size > 64 || bench_crc8(p + 2, size - 2)) return false;
    t->valid_crsf++;
    if (p[2] == 0x1e && size == 10) {
        t->pitch_rad1e4 = (int16_t)(256u*p[3] + p[4]);
        t->roll_rad1e4 = (int16_t)(256u*p[5] + p[6]);
        t->yaw_rad1e4 = (int16_t)(256u*p[7] + p[8]);
        t->attitude_at = now;
        return false;
    }
    if (p[2] == 0x21 && size >= 6 && size <= 13 && !p[size-2]) {
        /* Only a narrow printable alphabet may be sent to the serial console. */
        for (unsigned i=3; i<size-2; i++)
            if (!(p[i] >= 'A' && p[i] <= 'Z') && p[i]!='!' && p[i]!='*' && p[i]!='?') return false;
        memcpy(t->mode, p+3, size-4);
        t->mode_at = now;
        return false;
    }
    /* Single complete MSPv1 STATUS response. The number of extra flight-mode
     * bytes varies by build. Never use this diagnostic to infer permission. */
    if (size >= 30 && p[2] == 0x7b && p[3] == 0xea && p[4] == 0xc8 &&
        (p[5] & 0xf0) == 0x30 && p[6] == size - 9 && p[7] == 101) {
        const unsigned pos = 24 + (p[23] & 15);
        if (pos + 5 >= size || p[pos] < 3 || p[pos] > 32) return false;
        const uint32_t mask = p[pos+1] | (uint32_t)p[pos+2] << 8 |
                              (uint32_t)p[pos+3] << 16 | (uint32_t)p[pos+4] << 24;
        if (p[pos] < 32 && (mask >> p[pos])) return false;
        t->disable_flags = mask;
        t->disable_count = p[pos];
        /* The temperature ends the reply from version 1.46 of the interface on (Betaflight 4.5). */
        const uint16_t celsius = size >= pos + 9 ? p[pos+6] | p[pos+7] << 8 : 0, load = p[19] | p[20] << 8;
        t->celsius = celsius <= 150 ? celsius : 0;
        t->load_percent = load <= 100 ? load : 100;
        t->status_at = now;
        return false;
    }
    if (size == 20 && p[2] == 0x7b && p[3] == 0xea && p[4] == 0xc8 &&
        (p[5] & 0xf0) == 0x30 && p[6] == 11 && p[7] == 130) {
        t->cells = p[8];
        t->centivolts = p[17] + 256u * p[18];
        t->centiamps = (int16_t)(p[14] + 256u * p[15]);
        t->mah = p[12] + 256u * p[13];
        t->from_msp = true;
        const bool absent = !t->cells && t->centivolts <= 50 && p[11] <= 5;
        t->decivolts = (t->centivolts + 5) / 10;
        const bool single = t->cells == 1 && t->centivolts >= 350 && t->centivolts <= 440 &&
                            p[11] >= 35 && p[11] <= 44;
        bench_power(t, now, absent ? 1 : single ? 2 : 0);
        return true;
    }
    if (p[2] != 8 || size != 12 || p[10] > 100) return false;
    t->from_msp = false;
    t->decivolts = p[3]*256u + p[4];
    t->deciamps = p[5]*256u + p[6];
    t->mah = p[7]*65536u + p[8]*256u + p[9];
    t->percent = p[10];
    const bool single = t->decivolts >= 35 && t->decivolts <= 44;
    bench_power(t, now, t->decivolts <= 5 ? 1 : single ? 2 : 0);
    return true;
}

static enum bench_reading bench_accept(bench_telemetry_t *t, const uint8_t uid[4],
                                        const uint8_t p[8], int64_t now) {
    if ((p[0] & 3) != 3 || elrs_check(p, uid, 4) != 0) return BENCH_NONE;
    if (p[1] == 1 && (p[4] & 127) <= 100 && ((p[2]|p[3]) & 127)) {
        if (now - t->link_at >= BENCH_LINK_US) t->links = 0;
        t->rssi1 = p[2] & 127;
        t->rssi2 = p[3] & 127;
        t->model_match = (p[3] & 128) != 0;
        t->lq = p[4] & 127;
        const bool msp_confirm = (p[4] & 128) != 0;
        if (t->request_waiting && t->msp_confirm != msp_confirm) {
            t->request_waiting = false;
            if (t->request_final) {
                t->requests++;
                t->query_after = now + 900000;
            }
            t->request_final = !t->request_final;
        }
        t->msp_confirm = msp_confirm;
        t->snr = (int8_t)p[5];
        t->link_at = t->response_at = now;
        t->links++;
        return BENCH_LINK;
    }
    if ((p[1] & 3) != 2) return BENCH_NONE;
    const unsigned index = p[1] >> 2;
    t->data_count++;
    t->response_at = now;
    if (index == 63) {
        t->offset = 0;
        t->confirm = !t->confirm;
        return BENCH_DATA;
    }
    if (index == 1) t->offset = 0;
    if ((!index && !t->offset) || (index && index != t->offset/5u+1u)) return BENCH_DATA;
    if (t->offset > sizeof(t->bytes) - 5) {
        t->offset = 0;
        return BENCH_DATA;
    }
    memcpy(t->bytes + t->offset, p+2, 5);
    t->offset += 5;
    t->confirm = !t->confirm;
    if (index) return BENCH_DATA;
    const int64_t mode_at = t->mode_at, attitude_at = t->attitude_at, status_at = t->status_at;
    const bool battery = bench_crsf(t, now);
    t->offset = 0;
    if (t->mode_at != mode_at) return BENCH_MODE;
    if (t->attitude_at != attitude_at) return BENCH_ATTITUDE;
    if (t->status_at != status_at) return BENCH_STATUS;
    return battery ? BENCH_BATTERY : BENCH_DATA;
}

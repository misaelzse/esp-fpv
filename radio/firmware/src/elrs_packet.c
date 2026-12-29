#include "elrs_packet.h"

#include <string.h>
#include "elrs_link.h"

#define CRC_POLYNOMIAL 0x2e57 /* 14 bits */
#define TYPE_STICKS    0
#define TYPE_SYNC      2
#define RATE_250HZ     6
#define RATIO_1_IN_16  4 /* 1 / (1 << (8 - 4)) */
#define HOP_PACKETS    4

/* Writes the checksum into the first and last bytes. Stick packets are keyed with their place in the hop,
 * which stands in the checksum's bits of the first byte while it is computed. */
static void sign(const uint8_t uid[4], unsigned slot, uint8_t data[LORA_BYTES]) {
    const unsigned type = data[0];
    unsigned crc = (((unsigned)uid[2] << 8 | uid[3]) ^ ELRS_OTA_VERSION) & 0x3fff;
    for (unsigned i = 0; i < LORA_BYTES - 1; i++) {
        crc ^= (i ? data[i] : type | slot << 2) << 6;
        for (unsigned bit = 0; bit < 8; bit++) crc = crc & 0x2000 ? crc << 1 ^ CRC_POLYNOMIAL : crc << 1;
        crc &= 0x3fff;
    }
    data[0] = (uint8_t)(type | crc >> 8 << 2);
    data[LORA_BYTES - 1] = (uint8_t)crc;
}

void elrs_bench_sync(const uint8_t uid[4], uint8_t index, uint8_t counter, uint8_t data[LORA_BYTES]) {
    memset(data, 0, LORA_BYTES);
    data[0] = TYPE_SYNC;
    data[1] = index;
    data[2] = counter;
    data[3] = RATE_250HZ << 4 | RATIO_1_IN_16 << 1; /* Wide switches */
    memcpy(data + 4, uid + 1, 3);
    sign(uid, 0, data);
}

void elrs_drive_sticks(const uint8_t uid[4], uint8_t counter, const uint16_t sticks[4], bool arm,
                       const uint8_t switches[ELRS_SWITCHES], bool ack, uint8_t data[LORA_BYTES]) {
    static const uint8_t levels[] = {0, 64, 127}; /* of 127 */
    const unsigned turn = ((counter & 7u) + ((counter >> 3) & 1u)) % 8u; /* which switch follows AUX1 */
    memset(data, 0, LORA_BYTES);
    data[0] = TYPE_STICKS;
    uint64_t bits = 0;
    for (unsigned i = 0; i < 4; i++) bits |= (uint64_t)(sticks[i] & 1023) << 10 * i;
    for (unsigned i = 0; i < 5; i++) data[1 + i] = (uint8_t)(bits >> 8 * i);
    data[6] = arm ? 0x80 : 0;
    if (turn < ELRS_SWITCHES) data[6] |= levels[switches[turn]];
    else if (ack) data[6] |= 64;
    sign(uid, counter % HOP_PACKETS + 1, data);
}

void elrs_bench_sticks(const uint8_t uid[4], uint8_t counter, const uint16_t sticks[4], bool request_arm,
                       elrs_mode_t mode, bool ack, uint8_t data[LORA_BYTES]) {
    /* Last line of defence. No combination of caller arguments can request
     * ARM with nonzero throttle, a displaced stick, or a mode change. */
    request_arm = request_arm && mode == ELRS_ANGLE && sticks[2] == 0 && sticks[0] == 512 &&
                  sticks[1] == 512 && sticks[3] == 512;
    elrs_drive_sticks(uid, counter, sticks, request_arm, (const uint8_t[ELRS_SWITCHES]){mode}, ack, data);
}

static void bench_read(const uint8_t uid[4], bool final, uint8_t seq, bool status, uint8_t data[LORA_BYTES]) {
    /* CRSF MSP_REQ, no payload. Only MSP_STATUS (101) and MSP_BATTERY_STATE (130). */
    uint8_t request[10] = {0xc8, 7, 0x7a, 0xc8, 0xea, 0x30 | (seq & 15), 0, status ? 101 : 130, 0, 0};
    uint8_t crc = 0;
    for (unsigned i=2; i<8; i++) {
        crc ^= request[i];
        for (unsigned j=0; j<8; j++)
            crc = (uint8_t)(crc & 0x80 ? crc << 1 ^ 0xd5 : crc << 1);
    }
    request[8] = crc;
    data[0] = 1;
    data[1] = final ? 0 : 1;
    memcpy(data + 2, request + (final ? 5 : 0), 5);
    sign(uid, 0, data);
}

void elrs_battery_request(const uint8_t uid[4], bool final, uint8_t seq, uint8_t data[LORA_BYTES]) {
    bench_read(uid, final, seq, false, data);
}

void elrs_status_request(const uint8_t uid[4], bool final, uint8_t seq, uint8_t data[LORA_BYTES]) {
    bench_read(uid, final, seq, true, data);
}

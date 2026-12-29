/* The packets that an ExpressLRS 3.x transmitter sends at 250 Hz, in Wide switch mode with telemetry 1:16.
 * uid is bytes 2 to 5 of the binding UID. Portable C. */
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "lora_track.h"

/* The positions of the mode switch, AUX2 low, middle and high. The flight controller decides what they mean. Betaflight
 * flies in Acro where no mode is set, and calls it AIR while Airmode is on. */
typedef enum { ELRS_ANGLE, ELRS_HORIZON, ELRS_AIR } elrs_mode_t;

#define ELRS_SWITCHES 7 /* AUX2 to AUX8, each at 0, 1 or 2 for low, middle or high. The first one is the mode */

/* Tells a receiver where in the hop sequence the transmitter is. index is the place in the sequence and
 * counter the packet counter. */
void elrs_bench_sync(const uint8_t uid[4], uint8_t index, uint8_t counter, uint8_t data[LORA_BYTES]);
/* Sticks in ELRS units from 0 to 1023 (roll, pitch, throttle, yaw) and AUX1, the arm switch. ack confirms
 * a piece of telemetry, in the slot that Wide has for the power. One of the switches goes with each packet. */
void elrs_drive_sticks(const uint8_t uid[4], uint8_t counter, const uint16_t sticks[4], bool arm,
                       const uint8_t switches[ELRS_SWITCHES], bool ack, uint8_t data[LORA_BYTES]);
/* The same with AUX3 to AUX8 low, and AUX1 only goes high with AUX2 low, throttle at 0 and the other sticks at 512. */
void elrs_bench_sticks(const uint8_t uid[4], uint8_t counter, const uint16_t sticks[4], bool request_arm,
                       elrs_mode_t mode, bool ack, uint8_t data[LORA_BYTES]);

/* Two fixed 5-byte fragments of a read-only battery or status query. No arbitrary
 * MSP function, MSP payload, destination or serial passthrough. */
void elrs_battery_request(const uint8_t uid[4], bool final, uint8_t seq, uint8_t data[LORA_BYTES]);
void elrs_status_request(const uint8_t uid[4], bool final, uint8_t seq, uint8_t data[LORA_BYTES]);

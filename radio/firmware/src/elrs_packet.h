/* The packets that an ExpressLRS 3.x transmitter sends at 250 Hz, in Wide switch mode without telemetry.
 * uid is bytes 2 to 5 of the binding UID. Portable C. */
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "lora_track.h"

/* Tells a receiver where in the hop sequence the transmitter is. index is the place in the sequence and
 * counter the packet counter. */
void elrs_sync_packet(const uint8_t uid[4], uint8_t index, uint8_t counter, uint8_t data[LORA_BYTES]);
/* Sticks in ELRS units from 0 to 1023 (roll, pitch, throttle, yaw) and AUX1, the arm switch. The other
 * switches are sent low. */
void elrs_stick_packet(const uint8_t uid[4], uint8_t counter, const uint16_t sticks[4], bool aux1,
                       uint8_t data[LORA_BYTES]);

/* Disarmed OSD test, 12 s only. Three fixed excursions to 20 percent with AUX2
 * in its middle position. All axes centred, no ARM and no arbitrary inputs. */
int elrs_demo_index(unsigned slot);
void elrs_demo_packet(const uint8_t uid[4], unsigned index, uint8_t data[LORA_BYTES]);

/* The dedicated bench profile requests a reply in every sixteenth slot.
 * AUX2 is low or middle. ACK is sent in the TX-power slot of Wide. */
void elrs_bench_sync(const uint8_t uid[4], uint8_t index, uint8_t counter, uint8_t data[LORA_BYTES]);
void elrs_bench_sticks(const uint8_t uid[4], uint8_t counter, const uint16_t sticks[4], bool request_arm,
                       bool horizon, bool ack, uint8_t data[LORA_BYTES]);

/* Two fixed 5-byte fragments of a read-only battery or status query. No arbitrary
 * MSP function, MSP payload, destination or serial passthrough. */
void elrs_battery_request(const uint8_t uid[4], bool final, uint8_t seq, uint8_t data[LORA_BYTES]);
void elrs_status_request(const uint8_t uid[4], bool final, uint8_t seq, uint8_t data[LORA_BYTES]);

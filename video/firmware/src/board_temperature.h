/* The temperature of the ESP32-C5 itself, measured by the sensor in the chip. */
#pragma once

#ifdef __cplusplus
extern "C" {
#endif

/* Prints "TEMP c=47", or nothing while the sensor gives no value. The first call switches the sensor on. */
void board_temperature_print(void);

#ifdef __cplusplus
}
#endif

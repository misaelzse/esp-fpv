/* usb_port: the USB Serial/JTAG port, shared by the console and the USB video.
 *
 * Until the first video the console uses the bare 64-byte FIFO (main.c), so a
 * board without a host never waits on USB. usb_port_open() installs the
 * ESP-IDF driver: its interrupt keeps the FIFO full from a ring, whatever task
 * runs, and text no longer lands inside a row. It stays installed, because
 * other tasks may be printing through it at any time. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* False when there is no memory, or while the flight log dump holds the driver. */
bool usb_port_open(void);

/* One received byte, if there is any. Works before and after usb_port_open(). */
bool usb_port_read(uint8_t *key);

/* The whole block into the ring, or nothing when it has no room. Never waits. */
bool usb_port_write(const uint8_t *block, size_t bytes);

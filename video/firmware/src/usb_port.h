/* usb_port: the USB Serial/JTAG port, shared by the console and the USB video.
 *
 * Until the first video the console uses the bare 64-byte FIFO (main.c), so a board without a host never waits on
 * USB. usb_port_open() puts a ring and an interrupt in front of it: the FIFO stays full whatever task runs, and text
 * no longer lands inside a row. It stays open, because other tasks may be printing through it at any time.
 *
 * The driver of ESP-IDF reads a register for every byte, and ends a transfer whenever its ring runs dry. Every end
 * costs the program at the other end of the cable a wake-up (usb_ring.h). */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* False when there is no memory, or while the flight log dump holds the driver of ESP-IDF. */
bool usb_port_open(void);
bool usb_port_is_open(void);

/* One received byte, if there is any. Works before and after usb_port_open(). */
bool usb_port_read(uint8_t *key);

/* The whole block into the ring, or nothing when it has no room. Never waits. */
bool usb_port_write(const uint8_t *block, size_t bytes);

/* Before a pause: what was written reaches the program now. Otherwise some ms may pass. */
void usb_port_flush(void);

/* The last call before a restart into the loader of the ROM: the interrupt for sending would stay on in the port,
 * and the loader does not expect it. Nothing leaves the ring afterwards. */
void usb_port_stop(void);

/* A program that opens the port may reset the board by the order in which it sets RTS and DTR. */
void usb_port_allow_reset(bool allow);

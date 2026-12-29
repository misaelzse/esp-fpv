/* The part of the USB Serial/JTAG registers that usb_ready.h uses, as a simulated endpoint. */
#pragma once
#include <stdbool.h>
#include <stdint.h>

#define USB_SERIAL_JTAG_INTR_TOKEN_REC_IN_EP1 (1u << 8)

static struct {
    struct { unsigned in_ep1_state; } in_ep1_st;
    bool free, armed;
    uint32_t raised;
    unsigned ended;
} USB_SERIAL_JTAG;

static inline int usb_serial_jtag_ll_txfifo_writable(void) { return USB_SERIAL_JTAG.free; }
static inline uint32_t usb_serial_jtag_ll_get_intraw_mask(void) { return USB_SERIAL_JTAG.raised; }
static inline void usb_serial_jtag_ll_clr_intsts_mask(uint32_t mask) { USB_SERIAL_JTAG.raised &= ~mask; }
static inline void usb_serial_jtag_ll_txfifo_flush(void) {
    USB_SERIAL_JTAG.free = false;
    USB_SERIAL_JTAG.armed = true;
    USB_SERIAL_JTAG.ended++;
}

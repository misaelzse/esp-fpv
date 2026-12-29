/* Tells whether the USB Serial/JTAG port takes the next packet, and frees an endpoint that is stuck.
 *
 * A reset of the bus or of the chip in the middle of a packet can leave endpoint 1 idle while its FIFO is not free. No packet
 * is on its way then, the FIFO never empties, and everything sent later waits for it. ESP-IDF 5677b88 describes this state and
 * its cure: end the packet again. For a moment a healthy packet shows the same two bits, so the cure waits until the computer
 * has asked for data once more. Without an open port the computer does not ask, and nothing happens. */
#pragma once
#include <stdbool.h>
#include "hal/usb_serial_jtag_ll.h"

#define USB_READY_IDLE 1u /* state of endpoint 1 without a packet on its way */

static inline __attribute__((always_inline)) bool usb_ready(void) {
    static bool watching;
    if (USB_SERIAL_JTAG.in_ep1_st.in_ep1_state != USB_READY_IDLE) return false;
    if (usb_serial_jtag_ll_txfifo_writable()) {
        watching = false;
        return true;
    }
    if (!watching) {
        usb_serial_jtag_ll_clr_intsts_mask(USB_SERIAL_JTAG_INTR_TOKEN_REC_IN_EP1);
        watching = true;
    } else if (usb_serial_jtag_ll_get_intraw_mask() & USB_SERIAL_JTAG_INTR_TOKEN_REC_IN_EP1) {
        watching = false;
        /* The packet may have left between the two readings. */
        if (!usb_serial_jtag_ll_txfifo_writable()) usb_serial_jtag_ll_txfifo_flush();
    }
    return false;
}

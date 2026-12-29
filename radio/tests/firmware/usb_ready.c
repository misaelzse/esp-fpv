/* A stuck endpoint is freed, and a packet on its way is left alone. */
#undef NDEBUG
#include <assert.h>
#include <stdio.h>
#include "usb_ready.h"

static void start(bool free, bool armed, uint32_t raised) {
    USB_SERIAL_JTAG.in_ep1_st.in_ep1_state = 1;
    USB_SERIAL_JTAG.free = true;
    assert(usb_ready()); /* forgets what the test before has left */
    USB_SERIAL_JTAG.free = free;
    USB_SERIAL_JTAG.armed = armed;
    USB_SERIAL_JTAG.raised = raised;
    USB_SERIAL_JTAG.ended = 0;
}

/* The computer asks for data. It gets a packet that is on its way, and nothing from a stuck endpoint. */
static void computer_asks(void) {
    USB_SERIAL_JTAG.raised |= USB_SERIAL_JTAG_INTR_TOKEN_REC_IN_EP1;
    if (!USB_SERIAL_JTAG.armed) return;
    USB_SERIAL_JTAG.armed = false;
    USB_SERIAL_JTAG.free = true;
}

static void a_healthy_packet_is_not_ended_again(void) {
    start(false, true, USB_SERIAL_JTAG_INTR_TOKEN_REC_IN_EP1);
    for (int i = 0; i < 1000; i++) assert(!usb_ready());
    computer_asks();
    assert(usb_ready());
    assert(!USB_SERIAL_JTAG.ended);
}

static void a_stuck_endpoint_is_freed_when_the_computer_asks(void) {
    start(false, false, USB_SERIAL_JTAG_INTR_TOKEN_REC_IN_EP1); /* an old request does not count */
    for (int i = 0; i < 1000; i++) assert(!usb_ready());
    assert(!USB_SERIAL_JTAG.ended);
    computer_asks();
    assert(!usb_ready());
    assert(USB_SERIAL_JTAG.ended == 1);
    computer_asks();
    assert(usb_ready());
    assert(USB_SERIAL_JTAG.ended == 1);
}

static void a_closed_port_is_left_alone(void) {
    start(false, false, 0);
    for (int i = 0; i < 100000; i++) assert(!usb_ready());
    assert(!USB_SERIAL_JTAG.ended);
}

static void a_busy_endpoint_takes_nothing(void) {
    start(true, false, 0);
    USB_SERIAL_JTAG.in_ep1_st.in_ep1_state = 2;
    assert(!usb_ready());
    USB_SERIAL_JTAG.in_ep1_st.in_ep1_state = 1;
    assert(usb_ready());
}

int main(void) {
    a_healthy_packet_is_not_ended_again();
    a_stuck_endpoint_is_freed_when_the_computer_asks();
    a_closed_port_is_left_alone();
    a_busy_endpoint_takes_nothing();
    puts("The USB port frees a stuck endpoint and leaves a packet on its way alone");
}

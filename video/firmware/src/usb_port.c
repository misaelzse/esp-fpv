/* usb_port: the USB Serial/JTAG port of console and USB video. See usb_port.h. */
#include "usb_port.h"
#include "driver/usb_serial_jtag.h"
#include "driver/usb_serial_jtag_vfs.h"
#include "esp_attr.h"
#include "esp_heap_caps.h"
#include "esp_intr_alloc.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "hal/usb_serial_jtag_ll.h"
#include "soc/interrupts.h"
#include "usb_ring.h"

#define TX_RING_BYTES 4096u      /* 5 ms at 750 kB/s: longer than the computer looks away, too short to age */
#define TEXT_ROOM 256u           /* kept free by the video, or a busy port would silence the console */
#define TRANSFER_US 4000         /* longest time until the program gets a row */

static usb_ring_t s_tx;
static bool s_open;
static bool s_sending;           /* the interrupt is on */
static int64_t s_ended_us;       /* last end of a transfer that was asked for */
static portMUX_TYPE s_mux = portMUX_INITIALIZER_UNLOCKED;

#define TX_EMPTY USB_SERIAL_JTAG_INTR_SERIAL_IN_EMPTY
#define HOST_POLL USB_SERIAL_JTAG_INTR_TOKEN_REC_IN_EP1

/* ESP-IDF 5677b88 checks both endpoint state and data_free after a reset.
 * The pinned C5 HAL only tests data_free. An old token must never trigger a
 * flush; wait for the host to ask for a packet again. */
static inline __attribute__((always_inline)) void watch_next_poll(void)
{
    usb_serial_jtag_ll_clr_intsts_mask(HOST_POLL);
    usb_serial_jtag_ll_ena_intr_mask(HOST_POLL);
}

/* The computer has emptied the FIFO. Its flag stays set while there is nothing to send, so that switching the
 * interrupt on is enough to go on. */
static IRAM_ATTR void usb_port_interrupt(void *arg)
{
    (void)arg;
    const uint32_t irq = usb_serial_jtag_ll_get_intsts_mask();
    if (!(irq & (TX_EMPTY | HOST_POLL))) return;
    if (irq & HOST_POLL) {
        usb_serial_jtag_ll_disable_intr_mask(HOST_POLL);
        usb_serial_jtag_ll_clr_intsts_mask(HOST_POLL);
    }
    const int bytes = usb_ring_packet(&s_tx);
    if (bytes == USB_RING_NOTHING) {
        s_sending = false;
        usb_serial_jtag_ll_disable_intr_mask(TX_EMPTY | HOST_POLL);
        return;
    }
    if (irq & TX_EMPTY) usb_serial_jtag_ll_clr_intsts_mask(TX_EMPTY);
    const bool idle = REG_GET_FIELD(USB_SERIAL_JTAG_IN_EP1_ST_REG, USB_SERIAL_JTAG_IN_EP1_STATE) == 1u;
    if (!idle || !usb_serial_jtag_ll_txfifo_writable()) {
        if (irq & TX_EMPTY) watch_next_poll();
        else if (idle) usb_serial_jtag_ll_txfifo_flush();
        /* A busy FIFO is delivering a real packet. It will raise EMPTY.
         * No bytes leave the ring until we have written them to EP1. */
        return;
    }
    usb_serial_jtag_ll_disable_intr_mask(HOST_POLL);
    for (uint32_t done = 0; done < (uint32_t)bytes;) {
        uint32_t piece = (uint32_t)bytes - done;
        const uint8_t *from = usb_ring_piece(&s_tx, done, &piece), *const end = from + piece;
        while (from != end) USB_SERIAL_JTAG.ep1.val = *from++;
        done += piece;
    }
    /* The port sends a full FIFO by itself. */
    if ((uint32_t)bytes < USB_RING_PACKET) usb_serial_jtag_ll_txfifo_flush();
    usb_ring_sent(&s_tx, (uint32_t)bytes);
}

/* Inside the critical section. */
static void start_sending(void)
{
    if (s_sending || usb_ring_packet(&s_tx) == USB_RING_NOTHING) return;
    s_sending = true;
    usb_serial_jtag_ll_ena_intr_mask(USB_SERIAL_JTAG_INTR_SERIAL_IN_EMPTY);
}

bool usb_port_open(void)
{
    if (s_open) return true;
    if (usb_serial_jtag_is_driver_installed()) return false;
    uint8_t *ring = heap_caps_malloc(TX_RING_BYTES, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (!ring) return false;
    s_tx = (usb_ring_t){ .bytes = ring, .size = TX_RING_BYTES };
    /* The loader of the ROM leaves the interrupt for received bytes on, and a restart does not reset this block. Nobody
     * would clear that interrupt here, because the keys are polled: it would come again and again and stop all tasks. */
    usb_serial_jtag_ll_disable_intr_mask(USB_SERIAL_JTAG_LL_INTR_MASK);
    /* It goes on while a flash write keeps the cache closed: code and data are in internal memory. */
    if (esp_intr_alloc(ETS_USB_SERIAL_JTAG_INTR_SOURCE, ESP_INTR_FLAG_IRAM, usb_port_interrupt, NULL, NULL) != ESP_OK) {
        heap_caps_free(ring);
        return false;
    }
    s_open = true;
    usb_serial_jtag_vfs_use_driver();    /* the console's text now comes by usb_serial_jtag_write_bytes() */
    return true;
}

bool usb_port_is_open(void) { return s_open; }

bool usb_port_read(uint8_t *key) { return usb_serial_jtag_ll_read_rxfifo(key, 1) == 1; }

bool usb_port_write(const uint8_t *block, size_t bytes)
{
    const int64_t now = esp_timer_get_time();
    portENTER_CRITICAL(&s_mux);
    const bool taken = usb_ring_put(&s_tx, block, bytes, TEXT_ROOM);
    if (taken && now - s_ended_us >= TRANSFER_US) {
        s_ended_us = now;
        usb_ring_end(&s_tx);
    }
    start_sending();
    portEXIT_CRITICAL(&s_mux);
    return taken;
}

void usb_port_flush(void)
{
    portENTER_CRITICAL(&s_mux);
    usb_ring_end(&s_tx);
    start_sending();
    portEXIT_CRITICAL(&s_mux);
}

void usb_port_stop(void)
{
    portENTER_CRITICAL(&s_mux);
    s_sending = true;                    /* so that start_sending() does nothing */
    usb_serial_jtag_ll_disable_intr_mask(TX_EMPTY | HOST_POLL);
    portEXIT_CRITICAL(&s_mux);
}

void usb_port_allow_reset(bool allow) { USB_SERIAL_JTAG.chip_rst.usb_uart_chip_rst_dis = !allow; }

/* The linker sends the calls of usb_serial_jtag_write_bytes() here (CMakeLists.txt): the console of ESP-IDF has no
 * other way out than its own driver. */
int __real_usb_serial_jtag_write_bytes(const void *text, size_t bytes, TickType_t ticks);
int __wrap_usb_serial_jtag_write_bytes(const void *text, size_t bytes, TickType_t ticks);
int __wrap_usb_serial_jtag_write_bytes(const void *text, size_t bytes, TickType_t ticks)
{
    if (!s_open) return __real_usb_serial_jtag_write_bytes(text, bytes, ticks);
    for (;;) {
        portENTER_CRITICAL(&s_mux);
        const bool taken = usb_ring_put(&s_tx, text, bytes, 0);
        if (taken && memchr(text, '\n', bytes)) usb_ring_end(&s_tx);
        start_sending();
        portEXIT_CRITICAL(&s_mux);
        if (taken) return (int)bytes;
        if (!ticks--) return 0;
        vTaskDelay(1);
    }
}

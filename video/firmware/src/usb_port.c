/* usb_port: the USB Serial/JTAG port of console and USB video. See usb_port.h. */
#include "usb_port.h"
#include "driver/usb_serial_jtag.h"
#include "driver/usb_serial_jtag_vfs.h"
#include "hal/usb_serial_jtag_ll.h"

#define TX_RING_BYTES 2048u      /* 4.5 ms at 450 kB/s: longer than a pause of the video task, too short to age */
#define RX_RING_BYTES 256u

static volatile bool s_open;

bool usb_port_open(void)
{
    if (s_open) return true;
    if (usb_serial_jtag_is_driver_installed()) return false;
    usb_serial_jtag_driver_config_t cfg = { .tx_buffer_size = TX_RING_BYTES, .rx_buffer_size = RX_RING_BYTES };
    if (usb_serial_jtag_driver_install(&cfg) != ESP_OK) return false;
    usb_serial_jtag_vfs_use_driver();
    s_open = true;
    return true;
}

bool usb_port_read(uint8_t *key)
{
    /* The interrupt of the driver empties the receive FIFO, so the keys are in its ring. */
    return s_open ? usb_serial_jtag_read_bytes(key, 1, 0) == 1 : usb_serial_jtag_ll_read_rxfifo(key, 1) == 1;
}

bool usb_port_write(const uint8_t *block, size_t bytes)
{
    return usb_serial_jtag_write_bytes(block, bytes, 0) == (int)bytes;
}

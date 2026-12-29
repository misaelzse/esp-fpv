/* What usb_port.c takes from ESP-IDF, for a computer. The test usb_port.c plays the USB Serial/JTAG controller and the
 * program at the other end of the cable. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define IRAM_ATTR
typedef int esp_err_t;
#define ESP_OK 0

typedef struct { struct { uint32_t val; } ep1; struct { uint32_t usb_uart_chip_rst_dis; } chip_rst; } made_usb_t;
made_usb_t *made_usb(void);             /* every access to ep1 gives the place of the next byte */
#define USB_SERIAL_JTAG (*made_usb())

#define USB_SERIAL_JTAG_INTR_SERIAL_IN_EMPTY (1u << 3)
#define USB_SERIAL_JTAG_INTR_TOKEN_REC_IN_EP1 (1u << 8)
uint32_t usb_serial_jtag_ll_get_intsts_mask(void);
unsigned made_in_state(void);
#define REG_GET_FIELD(reg,field) made_in_state()
#define USB_SERIAL_JTAG_LL_INTR_MASK 0x7FFFFu
void usb_serial_jtag_ll_ena_intr_mask(uint32_t mask);
void usb_serial_jtag_ll_disable_intr_mask(uint32_t mask);
void usb_serial_jtag_ll_clr_intsts_mask(uint32_t mask);
int usb_serial_jtag_ll_txfifo_writable(void);
void usb_serial_jtag_ll_txfifo_flush(void);
int usb_serial_jtag_ll_read_rxfifo(uint8_t *key, uint32_t bytes);

bool usb_serial_jtag_is_driver_installed(void);
void usb_serial_jtag_vfs_use_driver(void);

#define ETS_USB_SERIAL_JTAG_INTR_SOURCE 0
#define ESP_INTR_FLAG_IRAM 1
esp_err_t esp_intr_alloc(int source, int flags, void (*handler)(void *), void *arg, void *handle);

#define MALLOC_CAP_INTERNAL 1u
#define MALLOC_CAP_8BIT 2u
void *heap_caps_malloc(size_t bytes, uint32_t caps);
void heap_caps_free(void *memory);

int64_t esp_timer_get_time(void);

typedef uint32_t TickType_t;
void vTaskDelay(TickType_t ticks);
typedef int portMUX_TYPE;
#define portMUX_INITIALIZER_UNLOCKED 0
void made_enter_critical(void);
void made_exit_critical(void);
#define portENTER_CRITICAL(mux) ((void)(mux), made_enter_critical())
#define portEXIT_CRITICAL(mux) ((void)(mux), made_exit_critical())

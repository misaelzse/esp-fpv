/* What ring_source.c takes from ESP-IDF and C5VRX, for a computer. The test ring_source.c plays the chip behind it. */
#pragma once
#include <stdbool.h>
#include <stdint.h>

#define IRAM_ATTR
#define CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ 240
#define IQ_RATE_HZ 40000000u
#define RAW_RING_BYTES 32768u
#define CONTROL_BYTES 4092u
#define MAX_RING_DESCRIPTORS 16

typedef struct { uint8_t *buffer; uint32_t length; } ring_node_t;

extern uint8_t s_raw_ring[RAW_RING_BYTES];
extern int s_rx_dma_ch, s_rx_node_count;
extern ring_node_t s_rx_nodes[MAX_RING_DESCRIPTORS];
extern volatile uint32_t s_rx_epoch;
int ring_node_index(uint32_t address);

typedef struct { struct { struct { struct { uint32_t val; } in_dscr_bf0; } in; } channel[1]; } made_dma_t;
const made_dma_t *made_dma(void);
#define AHB_DMA (*made_dma())

uint32_t esp_cpu_get_cycle_count(void);
int64_t esp_timer_get_time(void);

typedef int portMUX_TYPE;
#define portMUX_INITIALIZER_UNLOCKED 0
#define portENTER_CRITICAL(mux) (void)(mux)
#define portEXIT_CRITICAL(mux) (void)(mux)

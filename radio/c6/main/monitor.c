/* SPDX-License-Identifier: GPL-3.0-or-later
 * USB bench monitor for one preconfigured ExpressLRS 3.x 250 Hz link.
 * No servo, flight control output, over-air pairing or ELRS transmitter.
 */
#include <inttypes.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/usb_serial_jtag.h"
#include "esp_event.h"
#include "esp_log.h"
#include "esp_wifi.h"
#include "nvs_flash.h"
#include "c6_capture.h"
#include "lora_track.h"
#include "bench_telemetry.h"

static void reply(const char *s) {
    usb_serial_jtag_write_bytes(s, strlen(s), pdMS_TO_TICKS(10));
}
#include "elrs_uid.h"

static void radio_start(void) {
    static bool started;
    if (!started) {
        ESP_ERROR_CHECK(esp_event_loop_create_default());
        wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
        cfg.static_rx_buf_num = 4;
        ESP_ERROR_CHECK(esp_wifi_init(&cfg));
        ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));
        ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_NULL));
        ESP_ERROR_CHECK(esp_wifi_start());
        ESP_ERROR_CHECK(esp_wifi_set_ps(WIFI_PS_NONE));
        ESP_ERROR_CHECK(esp_wifi_set_promiscuous(true));
        ESP_ERROR_CHECK(esp_wifi_set_channel(1, WIFI_SECOND_CHAN_NONE));
        lora_track_init();
        started = true;
    }
    calibrate_rx();
}

static void self_test(void) {
    radio_start();
    tune_rx(ELRS_SYNC_CHANNEL);
    unsigned valid = 0, max_peak = 0, min_peak = UINT32_MAX, max_us = 0;
    capture_t c = {0};
    for (unsigned i = 0; i < 64; ++i) {
        c = (capture_t){0};
        const int64_t begin = esp_timer_get_time();
        if (capture_window(0, &c)) {
            const iq_piece_t parts[] = {{BANK0,c.split}, {BANK1+c.split,RING_PAIRS-c.split}, {BANK1,c.end}};
            unsigned peak;
            unsigned count = channel_filter(parts, 3, false, (iq16_t *)BANK0, &peak);
            if (count == (RING_PAIRS+c.end)/8 && peak) valid++;
            if (peak > max_peak) max_peak = peak;
            if (peak < min_peak) min_peak = peak;
        }
        unsigned took = (unsigned)(esp_timer_get_time() - begin);
        if (took > max_us) max_us = took;
        vTaskDelay(1);
    }
    char line[172];
    snprintf(line, sizeof(line), "TEST %u 64 %u %u %u %u %u %u %u %u %u %u\n",
        valid, c.elapsed, c.first, c.moved, c.stopped, c.split, c.end,
        min_peak, max_peak, max_us, (unsigned)esp_get_free_heap_size());
    reply(line);
}

#include "listen.h"

static void command(char *line) {
    if (!strcmp(line, "ID?")) reply("C6MON 1 ESP32-C6 RX-ONLY ELRS3-250\n");
    else if (!strcmp(line, "TEST")) self_test();
    else if (!strcmp(line, "STOP")) reply("STOPPED\n");
    else if (!strncmp(line, "WATCH ", 6)) {
        char *end = NULL;
        long seconds = strtol(line+6, &end, 10);
        if (*end || seconds < 1 || seconds > 600) reply("ERR duration\n");
        else watch((unsigned)seconds);
    } else if (!elrs_uid_command(line)) reply("ERR command\n");
}

void app_main(void) {
    esp_log_level_set("*", ESP_LOG_NONE);
    /* Corrupt/incompatible profile storage is a hard error. Never reformat it. */
    ESP_ERROR_CHECK(nvs_flash_init());
    usb_serial_jtag_driver_config_t usb = {.tx_buffer_size = 2048, .rx_buffer_size = 512};
    ESP_ERROR_CHECK(usb_serial_jtag_driver_install(&usb));
    char line[128] = {0};
    unsigned used = 0;
    bool invalid = false;
    while (true) {
        unsigned char c;
        if (usb_serial_jtag_read_bytes(&c, 1, pdMS_TO_TICKS(100)) != 1) continue;
        if (c == '\r') continue;
        if (c != '\n') {
            if (c < 32 || c > 126 || used >= sizeof(line)-1) invalid = true;
            else line[used++] = (char)c;
            continue;
        }
        line[used] = 0;
        if (invalid) reply("ERR line\n");
        else if (used) command(line);
        explicit_bzero(line, sizeof(line));
        used = 0;
        invalid = false;
    }
}

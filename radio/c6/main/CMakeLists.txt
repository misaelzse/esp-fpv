if(NOT IDF_TARGET STREQUAL "esp32c6")
    message(FATAL_ERROR "This monitor targets only ESP32-C6")
endif()
set(sdr "$ENV{ESP_SDR}/main")
set(shared "${CMAKE_CURRENT_LIST_DIR}/../../firmware/src")
if(NOT EXISTS "${sdr}/targets/esp32c6/chip.h")
    message(FATAL_ERROR "Set ESP_SDR to the pinned ESP-SDR checkout")
endif()
idf_component_register(
    SRCS "monitor.c" "${shared}/channel_filter.c" "${shared}/elrs_link.c" "${shared}/lora_track.c"
         "${sdr}/common/rx_recalibration.c" "${sdr}/common/rx_calibration_state.c"
    PRIV_INCLUDE_DIRS "${shared}" "${sdr}/common" "${sdr}/targets/esp32c6"
    REQUIRES esp_hw_support esp_phy esp_wifi nvs_flash esp_timer esp_driver_usb_serial_jtag)
target_link_options(${COMPONENT_LIB} INTERFACE
    "-T${sdr}/targets/esp32c6/sram_guard.ld"
    "-Wl,--wrap=chip_v7_set_chan_ana")
include("${sdr}/common/rx_calibration_link.cmake")

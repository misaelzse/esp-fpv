idf_component_register(SRCS "card_main.c" "card_check.c" "panel.c" "drawing.c" "key.c" "light.c"
    INCLUDE_DIRS "." REQUIRES esp_driver_gpio esp_driver_spi esp_driver_rmt esp_lcd esp_timer esp_system esp_hw_support esp_driver_usb_serial_jtag sdmmc esp_driver_sdspi esp_hal_usb vfs)

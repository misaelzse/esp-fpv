// SPDX-License-Identifier: GPL-3.0-only
// Waveshare ESP32-C5-LCD-1.47. No SD driver: its chip select must stay inactive.
#include "panel.h"
#include "card_check.h"
#include "driver/gpio.h"
#include "driver/spi_master.h"
#include "esp_check.h"
#include "esp_lcd_io_spi.h"
#include "esp_lcd_panel_ops.h"
#include "esp_lcd_panel_vendor.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

enum { SD_CS=4, DATA=6, CLOCK=7, LIGHT=10, CS=23, DC=24, RESET=26 };
static esp_lcd_panel_handle_t panel;
static SemaphoreHandle_t sent;
static bool pending;
static const char *const tag = "lcd";
static bool sent_isr(esp_lcd_panel_io_handle_t io, esp_lcd_panel_io_event_data_t *event, void *arg)
{
    (void)io; (void)event;
    BaseType_t wake=pdFALSE;
    xSemaphoreGiveFromISR((SemaphoreHandle_t)arg,&wake);
    return wake==pdTRUE;
}

esp_err_t lcd_finish(void)
{
    if (pending && xSemaphoreTake(sent,pdMS_TO_TICKS(180))!=pdTRUE) return ESP_ERR_TIMEOUT;
    pending=false;
    return ESP_OK;
}

esp_err_t lcd_orient(bool turn)
{
    ESP_RETURN_ON_ERROR(lcd_finish(),tag,"busy");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_swap_xy(panel,true),tag,"swap");
    // Landscape rotation 3 (MV|MY). The invisible 34-pixel bands move to Y.
    ESP_RETURN_ON_ERROR(esp_lcd_panel_mirror(panel,turn,!turn),tag,"mirror");
    return esp_lcd_panel_set_gap(panel,0,34);
}

esp_err_t lcd_start(void)
{
    const gpio_config_t pins={.pin_bit_mask=(1ULL<<SD_CS)|(1ULL<<LIGHT)|(1ULL<<CS),.mode=GPIO_MODE_OUTPUT};
    ESP_RETURN_ON_ERROR(gpio_config(&pins),tag,"pins");
    ESP_RETURN_ON_ERROR(gpio_set_level(CS,1),tag,"LCD select");
    ESP_RETURN_ON_ERROR(gpio_set_level(SD_CS,1),tag,"card select");
    ESP_RETURN_ON_ERROR(gpio_set_level(LIGHT,0),tag,"light");
    sent=xSemaphoreCreateBinary();
    if (!sent) return ESP_ERR_NO_MEM;
    spi_bus_config_t bus={.sclk_io_num=CLOCK,.mosi_io_num=DATA,.miso_io_num=5,
        .quadwp_io_num=-1,.quadhd_io_num=-1,.max_transfer_sz=LCD_WIDTH*LCD_ROWS*2};
    ESP_RETURN_ON_ERROR(spi_bus_initialize(SPI2_HOST,&bus,SPI_DMA_CH_AUTO),tag,"bus");
    // Enter SPI mode with the card before the first display command on this bus.
    sd_check();
    esp_lcd_panel_io_handle_t io=NULL;
    const esp_lcd_panel_io_spi_config_t link={.cs_gpio_num=CS,.dc_gpio_num=DC,.spi_mode=0,
        .pclk_hz=LCD_CLOCK,.lcd_cmd_bits=8,.lcd_param_bits=8,.trans_queue_depth=3,
        .on_color_trans_done=sent_isr,.user_ctx=sent};
    ESP_RETURN_ON_ERROR(esp_lcd_new_panel_io_spi(SPI2_HOST,&link,&io),tag,"spi");
    const esp_lcd_panel_dev_config_t glass={.reset_gpio_num=RESET,
        .rgb_ele_order=LCD_RGB_ELEMENT_ORDER_RGB,.bits_per_pixel=16};
    ESP_RETURN_ON_ERROR(esp_lcd_new_panel_st7789(io,&glass,&panel),tag,"panel");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_reset(panel),tag,"reset");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_init(panel),tag,"init");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_invert_color(panel,true),tag,"invert");
    ESP_RETURN_ON_ERROR(lcd_orient(false),tag,"rotation");
    return esp_lcd_panel_disp_on_off(panel,true);
}

esp_err_t lcd_push(int x,int y,int w,int h,const uint16_t *pixels)
{
    if (!pixels||x<0||y<0||w<1||w>LCD_WIDTH||h<1||h>LCD_ROWS||
        x>LCD_WIDTH-w||y>LCD_HEIGHT-h) return ESP_ERR_INVALID_ARG;
    esp_err_t e=lcd_finish();
    if(e!=ESP_OK) return e;
    e=esp_lcd_panel_draw_bitmap(panel,x,y,x+w,y+h,pixels);
    pending=(e==ESP_OK);
    return e;
}

void lcd_light(bool on) { gpio_set_level(LIGHT,on); }

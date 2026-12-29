// SPDX-License-Identifier: GPL-3.0-only
// Waveshare ESP32-C5-LCD-1.47. SPI2 is shared by the LCD and SD slot.
#include "panel.h"
#include "card_check.h"
#include "driver/gpio.h"
#include "driver/spi_master.h"
#include "esp_check.h"
#include "esp_lcd_io_spi.h"
#include "esp_lcd_panel_io.h"
#include "esp_lcd_panel_commands.h"
#include "esp_lcd_panel_ops.h"
#include "esp_lcd_panel_vendor.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

enum { SD_CS=4, DATA=6, CLOCK=7, LIGHT=10, CS=LCD_SELECT, DC=24, RESET=26 };
static esp_lcd_panel_handle_t panel;
static SemaphoreHandle_t sent;
static unsigned pending;
static esp_lcd_panel_io_handle_t io;
static int cursor=-1,left,span;
static const char *const tag = "lcd";
static bool sent_isr(esp_lcd_panel_io_handle_t io, esp_lcd_panel_io_event_data_t *event, void *arg)
{
    (void)io; (void)event;
    BaseType_t wake=pdFALSE;
    xSemaphoreGiveFromISR((SemaphoreHandle_t)arg,&wake);
    return wake==pdTRUE;
}

static esp_err_t drain(void)
{
    while(pending){
        if(xSemaphoreTake(sent,pdMS_TO_TICKS(180))!=pdTRUE)return ESP_ERR_TIMEOUT;
        pending--;
    }
    return ESP_OK;
}

esp_err_t lcd_finish(void)
{
    cursor=-1;
    return drain();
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
    const gpio_config_t pins={.pin_bit_mask=(1ULL<<LIGHT),.mode=GPIO_MODE_OUTPUT};
    ESP_RETURN_ON_ERROR(gpio_config(&pins),tag,"pins");
    ESP_RETURN_ON_ERROR(gpio_reset_pin(CS),tag,"LCD CS");
    ESP_RETURN_ON_ERROR(gpio_set_level(CS,1),tag,"LCD select");
    ESP_RETURN_ON_ERROR(gpio_set_direction(CS,GPIO_MODE_OUTPUT),tag,"LCD direction");
    // Hold the card inactive before bus initialization. SDSPI will claim CS.
    ESP_RETURN_ON_ERROR(gpio_reset_pin(SD_CS),tag,"card reset");
    ESP_RETURN_ON_ERROR(gpio_set_level(SD_CS,1),tag,"card select");
    ESP_RETURN_ON_ERROR(gpio_set_direction(SD_CS,GPIO_MODE_OUTPUT),tag,"card direction");
    ESP_RETURN_ON_ERROR(gpio_set_level(LIGHT,0),tag,"light");
    sent=xSemaphoreCreateBinary();
    if (!sent) return ESP_ERR_NO_MEM;
    spi_bus_config_t bus={.sclk_io_num=CLOCK,.mosi_io_num=DATA,.miso_io_num=5,
        .quadwp_io_num=-1,.quadhd_io_num=-1,.max_transfer_sz=LCD_WIDTH*LCD_ROWS*2,.dma_burst_size=4};
    ESP_RETURN_ON_ERROR(spi_bus_initialize(SPI2_HOST,&bus,SPI_DMA_CH_AUTO),tag,"bus");
    gpio_pullup_en(5);
    gpio_pullup_en(DATA);
    gpio_pullup_en(CLOCK);
    vTaskDelay(pdMS_TO_TICKS(2000));
    sd_check();
    const esp_lcd_panel_io_spi_config_t link={.cs_gpio_num=CS,.dc_gpio_num=DC,.spi_mode=0,
        .pclk_hz=LCD_CLOCK,.cs_ena_pretrans=1,.cs_ena_posttrans=1,.lcd_cmd_bits=8,.lcd_param_bits=8,.trans_queue_depth=3,
        .on_color_trans_done=sent_isr,.user_ctx=sent};
    ESP_RETURN_ON_ERROR(esp_lcd_new_panel_io_spi(SPI2_HOST,&link,&io),tag,"spi");
    const esp_lcd_panel_dev_config_t glass={.reset_gpio_num=RESET,
        .rgb_ele_order=LCD_RGB_ELEMENT_ORDER_RGB,.bits_per_pixel=16};
    ESP_RETURN_ON_ERROR(esp_lcd_new_panel_st7789(io,&glass,&panel),tag,"panel");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_reset(panel),tag,"reset");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_init(panel),tag,"init");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_invert_color(panel,true),tag,"invert");
    ESP_RETURN_ON_ERROR(lcd_orient(false),tag,"rotation");
    ESP_RETURN_ON_ERROR(esp_lcd_panel_disp_on_off(panel,true),tag,"display");
    // Ready for the first frame.
    return ESP_OK;
}

esp_err_t lcd_push(int x,int y,int w,int h,const uint16_t *pixels)
{
    if (!pixels||x<0||y<0||w<1||w>LCD_WIDTH||h<1||h>LCD_HEIGHT||w*h>LCD_WIDTH*LCD_ROWS||
        x>LCD_WIDTH-w||y>LCD_HEIGHT-h) return ESP_ERR_INVALID_ARG;
    esp_err_t e=lcd_finish();
    if(e!=ESP_OK) return e;
    e=esp_lcd_panel_draw_bitmap(panel,x,y,x+w,y+h,pixels);
    pending=(e==ESP_OK);
    return e;
}

// Section 8.6 of the ST7789VW data sheet permits pausing after a whole byte.
// A gap or a new frame always starts with fresh column and row addresses.
esp_err_t lcd_stream_push(int x,int y,int w,int h,const uint16_t *pixels)
{
    if(!pixels||x<0||y<0||w<1||w>LCD_WIDTH||h<1||h>LCD_ROWS||
       x>LCD_WIDTH-w||y>LCD_HEIGHT-h)return ESP_ERR_INVALID_ARG;
    bool start=y==0||x!=left||y!=cursor||w!=span;
    ESP_RETURN_ON_ERROR(drain(),tag,"stream busy");
    if(start){
        cursor=-1;
        uint16_t end=x+w-1,top=y+34,bottom=LCD_HEIGHT+34-1;
        const uint8_t col[]={x>>8,x,end>>8,end};
        const uint8_t row[]={top>>8,top,bottom>>8,bottom};
        ESP_RETURN_ON_ERROR(esp_lcd_panel_io_tx_param(io,LCD_CMD_CASET,col,4),tag,"columns");
        ESP_RETURN_ON_ERROR(esp_lcd_panel_io_tx_param(io,LCD_CMD_RASET,row,4),tag,"rows");
    }
    esp_err_t e=esp_lcd_panel_io_tx_color(io,start?LCD_CMD_RAMWR:-1,pixels,2*w*h);
    if(e==ESP_OK){
        pending++;
        cursor=y+h;
        left=x;
        span=w;
    }else cursor=-1;
    return e;
}

void lcd_light(bool on) { gpio_set_level(LIGHT,on); }

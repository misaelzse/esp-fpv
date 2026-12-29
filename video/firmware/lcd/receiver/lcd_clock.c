// SPDX-License-Identifier: GPL-3.0-only
// Waveshare C5, pinned ESP-IDF. The ST7789V3 requires a 16 ns write cycle
// and at least 7 ns per half-cycle. SPI2 can use PLL_F120M / 2, but the
// pinned driver's public source list only offers PLL_F160M, RC and XTAL.
// The ISR wrapper changes the source only between the LCD's private
// pre/post callbacks, after device setup and before starting a transfer.
// Never touch sampling, SD speed, source dividers or another SPI device.
#include "panel.h"
#include "driver/spi_master.h"
#include "esp_private/esp_clk_tree_common.h"
#include "esp_attr.h"
#include "soc/pcr_reg.h"
#include "soc/soc.h"

static transaction_cb_t before,after;
static unsigned saved_source;

static void IRAM_ATTR lcd_before(spi_transaction_t *transaction)
{
    if(before)before(transaction);
    saved_source=REG_GET_FIELD(PCR_SPI2_CLKM_CONF_REG,PCR_SPI2_CLKM_SEL);
    REG_SET_FIELD(PCR_SPI2_CLKM_CONF_REG,PCR_SPI2_CLKM_SEL,3);
}
static void IRAM_ATTR lcd_after(spi_transaction_t *transaction)
{
    REG_SET_FIELD(PCR_SPI2_CLKM_CONF_REG,PCR_SPI2_CLKM_SEL,saved_source);
    if(after)after(transaction);
}

esp_err_t __real_spi_bus_add_device(spi_host_device_t,const spi_device_interface_config_t *,spi_device_handle_t *);
esp_err_t __wrap_spi_bus_add_device(spi_host_device_t host,const spi_device_interface_config_t *config,
                                    spi_device_handle_t *device)
{
    if(!config||host!=SPI2_HOST||config->spics_io_num!=LCD_SELECT||
       config->clock_speed_hz!=LCD_CLOCK||LCD_CLOCK!=60000000)
        return __real_spi_bus_add_device(host,config,device);

    spi_device_interface_config_t c=*config;
    esp_err_t rc=esp_clk_tree_enable_src(SOC_MOD_CLK_PLL_F120M,true);
    if(rc!=ESP_OK){
        c.clock_speed_hz=40000000;
        return __real_spi_bus_add_device(host,&c,device);
    }
    before=config->pre_cb;
    after=config->post_cb;
    c.pre_cb=lcd_before;
    c.post_cb=lcd_after;
    // Request the undivided SPI master clock. Its actual source is set
    // above before the start bit. Default SPI2 pre-divider is two.
    c.clock_speed_hz=80000000;
    rc=__real_spi_bus_add_device(host,&c,device);
    if(rc!=ESP_OK)(void)esp_clk_tree_enable_src(SOC_MOD_CLK_PLL_F120M,false);
    return rc;
}

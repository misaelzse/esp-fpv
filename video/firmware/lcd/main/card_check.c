// SPDX-License-Identifier: GPL-3.0-only
// No filesystem mount. The first sector is compared in RAM and never logged.
#include <stdbool.h>
#include <string.h>
#include "card_check.h"
#include "driver/sdspi_host.h"
#include "driver/gpio.h"
#include "sdmmc_cmd.h"
#include "esp_heap_caps.h"

sd_status_t sd_status;
static sdspi_dev_handle_t card_device;
void sd_check(void)
{
    sd_status=(sd_status_t){.result=ESP_FAIL};
    sdmmc_host_t host=SDSPI_HOST_DEFAULT();
    host.max_freq_khz=4000;
    sdspi_device_config_t spec=SDSPI_DEVICE_CONFIG_DEFAULT();
    spec.host_id=SPI2_HOST;
    spec.gpio_cs=GPIO_NUM_4;
    sdspi_dev_handle_t dev;
    esp_err_t err=sdspi_host_init();
    bool created=false;
    if(err==ESP_OK){
        err=sdspi_host_init_device(&spec,&dev);
        created=err==ESP_OK;
    }
    if(created){
        host.slot=dev;
        sdmmc_card_t card={0};
        err=sdmmc_card_init(&host,&card);
        if(err==ESP_OK){
            size_t len=card.csd.sector_size;
            sd_status.found=true;
            sd_status.mib=(uint64_t)card.csd.capacity*len/1048576;
            if(len<128||len>4096) err=ESP_ERR_INVALID_SIZE;
            else{
                uint8_t *buf=heap_caps_malloc(2*len,MALLOC_CAP_INTERNAL|MALLOC_CAP_DMA);
                if(!buf)err=ESP_ERR_NO_MEM;
                else{
                    err=sdmmc_read_sectors(&card,buf,0,1);
                    if(err==ESP_OK)err=sdmmc_read_sectors(&card,buf+len,0,1);
                    if(err==ESP_OK){
                        sd_status.repeated=!memcmp(buf,buf+len,len);
                        if(!sd_status.repeated)err=ESP_ERR_INVALID_CRC;
                    }
                    memset(buf,0,2*len);
                    heap_caps_free(buf);
                }
            }
        }
        // Keep the device attached with CS high. IDF releases the pin back to
        // floating input on removal, which is unsafe while the panel uses SPI.
        card_device=dev;
    }
    sd_status.result=err;
    gpio_set_level(4,1);
    gpio_set_direction(4,GPIO_MODE_OUTPUT);
}

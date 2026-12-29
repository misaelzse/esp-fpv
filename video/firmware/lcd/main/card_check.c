// SPDX-License-Identifier: GPL-3.0-only
// Boot only probes the card. The separate FAT32 operation requires confirmation.
#include <stdbool.h>
#include <string.h>
#include "card_check.h"
#include "driver/sdspi_host.h"
#include "driver/gpio.h"
#include "sdmmc_cmd.h"
#include "esp_heap_caps.h"
#include "driver/spi_master.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

sd_status_t sd_status;
static sdmmc_card_t card;
#ifdef LCD_LOCAL_STORAGE
#include "ff.h"
#include "esp_private/sdmmc_common.h"
#include <stdio.h>
#include "diskio_impl.h"

static bool formatting;
static TaskHandle_t writer;
static spi_device_handle_t sd_data;
static unsigned writes,ambiguous,readbacks;

// ESP-IDF 25fe69f9 sdspi_host.c sends a single sector then polls for
// the CRC and response. Queueing just the data phase leaves a variable
// gap under radio load. Scope this workaround to the CMD24 writer, its
// peripheral, and that exact pair of transactions. Screen DMA is untouched.
esp_err_t __real_spi_device_transmit(spi_device_handle_t device,spi_transaction_t *t);
esp_err_t __real_spi_device_polling_transmit(spi_device_handle_t device,spi_transaction_t *t);
esp_err_t __wrap_spi_device_transmit(spi_device_handle_t device,spi_transaction_t *t)
{
    if(t->length==4096&&t->tx_buffer&&!t->rx_buffer&&(t->flags&SPI_TRANS_DMA_USE_PSRAM)
       &&writer&&xTaskGetCurrentTaskHandle()==writer){
        sd_data=device;
        return __real_spi_device_polling_transmit(device,t);
    }
    return __real_spi_device_transmit(device,t);
}
esp_err_t __wrap_spi_device_polling_transmit(spi_device_handle_t device,spi_transaction_t *t)
{
    // One extra idle byte. The driver initializes all four bytes and
    // still inspects response byte 2. Restore the caller's descriptor.
    bool token=sd_data&&device==sd_data&&t->length==24&&
        t->flags==(SPI_TRANS_USE_TXDATA|SPI_TRANS_USE_RXDATA)&&t->tx_data[3]==0xff;
    if(token){sd_data=NULL;t->length=32;}
    esp_err_t rc=__real_spi_device_polling_transmit(device,t);
    if(token)t->length=24;
    return rc;
}
static _Alignas(4) uint8_t confirmation[512];

static DSTATUS disk_ready(BYTE n){(void)n;return sdmmc_get_status(&card)==ESP_OK?0:STA_NOINIT;}
static DSTATUS disk_state(BYTE n){(void)n;return sd_status.repeated?0:STA_NOINIT;}
static DRESULT disk_fetch(BYTE n,BYTE *data,uint32_t sector,UINT count)
{
    (void)n;
    return sdmmc_read_sectors(&card,data,sector,count)==ESP_OK?RES_OK:RES_ERROR;
}

static bool one_sector(const BYTE *data,uint32_t lba)
{
    if(formatting&&sdmmc_read_sectors(&card,confirmation,lba,1)==ESP_OK&&
       !memcmp(data,confirmation,sizeof confirmation))return true;
    for(unsigned attempt=0;attempt<3;attempt++){
        if(attempt)vTaskDelay(pdMS_TO_TICKS(25));
        if(sdmmc_get_status(&card)!=ESP_OK)return false;
        sd_data=NULL;
        writer=xTaskGetCurrentTaskHandle();
        esp_err_t rc=sdmmc_write_sectors(&card,data,lba,1);
        sd_data=NULL;
        writer=NULL;
        writes++;
        if(rc==ESP_ERR_INVALID_RESPONSE)ambiguous++;
        if(rc!=ESP_OK&&rc!=ESP_ERR_INVALID_RESPONSE)return false;
        if(rc==ESP_OK&&!formatting)return true;
        vTaskDelay(pdMS_TO_TICKS(5));
        esp_err_t st=sdmmc_get_status(&card);
        if(st!=ESP_OK)return false;
        if(sdmmc_read_sectors(&card,confirmation,lba,1)==ESP_OK&&
           !memcmp(data,confirmation,sizeof confirmation)){readbacks++;return true;}
        printf("LCD_DISK mismatch lba=%u attempt=%u rc=%x\n",(unsigned)lba,attempt+1,(unsigned)rc);
    }
    return false;
}
static DRESULT disk_commit(BYTE n,const BYTE *data,uint32_t sector,UINT count)
{
    (void)n;
    if(!count||count>card.csd.capacity||sector>card.csd.capacity-count)return RES_PARERR;
    for(unsigned k=0;k<count;k++,data+=512){
        if(!one_sector(data,sector+k))return RES_ERROR;
    }
    return RES_OK;
}

static DRESULT disk_info(BYTE n,BYTE cmd,void *buf)
{
    switch(cmd){
    case CTRL_SYNC:return disk_ready(n)?RES_ERROR:RES_OK;
    case GET_SECTOR_COUNT:*(DWORD*)buf=card.csd.capacity;return RES_OK;
    case GET_SECTOR_SIZE:*(WORD*)buf=512;return RES_OK;
    case GET_BLOCK_SIZE:*(DWORD*)buf=1;return RES_OK;
    default:return RES_PARERR;
    }
}
static const ff_diskio_impl_t disk_ops={disk_ready,disk_state,disk_fetch,disk_commit,disk_info};
static FATFS volume;
static FRESULT mount_current(void)
{
    FRESULT result=f_mount(&volume,sd_status.drive,1);
    sd_status.mount_result=(uint8_t)result;
    sd_status.mounted=result==FR_OK;
    sd_status.format=sd_status.mounted?volume.fs_type:0;
    return result;
}

bool sd_format_supported(void)
{
    return sd_status.repeated&&sd_status.drive[0]&&card.csd.sector_size==512&&
        sd_status.mib>=1024&&sd_status.mib<=32768;
}

bool sd_same_card(void)
{
    sdmmc_cid_t now={0};
    if(!sd_status.repeated||card.is_mmc)return false;
    esp_err_t rc=sdmmc_send_cmd_send_cid(&card,&now);
    if(rc!=ESP_OK||memcmp(&now,&card.cid,sizeof now)){
        printf("LCD_ID unexpected=%x\n",(unsigned)rc);
        return false;
    }
    return true;
}

bool sd_make_fat32(uint8_t *workspace)
{
    if(!workspace||!sd_format_supported())return false;
    // An explicit confirmation belongs to the card seen at boot. Refuse if
    // that card was removed or replaced while the question was on the LCD.
    if(!sd_same_card())return false;
    // Caller lends one 5120-byte DMA tile while the "do not unplug" page is static.
    sd_status.mounted=false;
    FRESULT res=f_mount(NULL,sd_status.drive,0);
    const MKFS_PARM fmt={.fmt=FM_FAT32,.n_fat=2,.au_size=sd_status.mib>4096?32768:4096};
    formatting=true;
    if(res==FR_OK)res=f_mkfs(sd_status.drive,&fmt,workspace,512);
    formatting=false;
    printf("LCD_FORMAT result=%d\n",res);
    (void)mount_current();
    return res==FR_OK&&sd_status.mounted&&volume.fs_type==FS_FAT32;
}
void sd_write_counters(void)
{
    printf("LCD_IO sectors=%u ambiguous=%u readbacks=%u\n",writes,ambiguous,readbacks);
}

static void mount_card(void)
{
    BYTE number;
    if(!sd_status.repeated||ff_diskio_get_drive(&number)!=ESP_OK||number>9)return;
    sd_status.drive[0]='0'+number;
    sd_status.drive[1]=':';
    if(card.csd.sector_size!=512)return;
    ff_diskio_register(number,&disk_ops);
    (void)mount_current();
}
#endif
// Return only filesystem classification and occupancy of a few sample
// sectors. Samples are not an indication that the card is safe to erase.
static void inspect(uint8_t *p)
{
    const uint32_t cap=card.csd.capacity;
    media_info_t m=first_sector(p,cap);
    if(m.start&&sdmmc_read_sectors(&card,p,m.start,1)==ESP_OK)
        m.partition=sector_kind(p);
    if(cap>8192){
        uint32_t samples[]={1,2,63,2048,8192,cap/4,cap/2,cap-1};
        for(unsigned i=0;i<sizeof(samples)/sizeof(*samples);i++){
            if(sdmmc_read_sectors(&card,p,samples[i],1)!=ESP_OK)continue;
            m.checked++;
            if(all_equal(p,0)||all_equal(p,255))m.empty++;
        }
    }
    sd_status.media=m;
}
void sd_check(void)
{
    sd_status=(sd_status_t){.result=ESP_FAIL};
    sdmmc_host_t host=SDSPI_HOST_DEFAULT();
    host.max_freq_khz=10000;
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
        memset(&card,0,sizeof card);
        err=sdmmc_card_init(&host,&card);
        if(err!=ESP_OK){
            vTaskDelay(pdMS_TO_TICKS(100));
            memset(&card,0,sizeof card);
            err=sdmmc_card_init(&host,&card);
        }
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
                        else if(len==512)inspect(buf);
                    }
                    memset(buf,0,2*len);
                    heap_caps_free(buf);
                }
            }
        }
        // Keep the device attached with CS high. IDF releases the pin back to
        // floating input on removal, which is unsafe while the panel uses SPI.
#ifdef LCD_LOCAL_STORAGE
        mount_card();
#endif
    }
    sd_status.result=err;
    gpio_set_level(4,1);
    gpio_set_direction(4,GPIO_MODE_OUTPUT);
}

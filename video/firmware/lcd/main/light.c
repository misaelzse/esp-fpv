// SPDX-License-Identifier: GPL-3.0-only
#include "light.h"
#include "driver/rmt_tx.h"

// A single RGB pixel. No polling loop, no DMA channel reserved for the LED.
esp_err_t pixel_set(uint8_t red,uint8_t green,uint8_t blue)
{
    static rmt_channel_handle_t ch;
    static rmt_encoder_handle_t encoder;
    static bool ready;
    if(!ready) {
        if(ch) return ESP_ERR_INVALID_STATE;
        const rmt_tx_channel_config_t cfg={.gpio_num=8,.clk_src=RMT_CLK_SRC_DEFAULT,
            .resolution_hz=10000000,.mem_block_symbols=48,.trans_queue_depth=1};
        esp_err_t r=rmt_new_tx_channel(&cfg,&ch);
        if(r!=ESP_OK) return r;
        const rmt_copy_encoder_config_t copy={};
        r=rmt_new_copy_encoder(&copy,&encoder);
        if(r!=ESP_OK) return r;
        r=rmt_enable(ch);
        if(r!=ESP_OK) return r;
        ready=true;
    }
    uint32_t value=((uint32_t)red<<16)|((uint32_t)green<<8)|blue;
    static rmt_symbol_word_t symbols[25];
    for(int i=0;i<24;i++){
        int hi=(value&(1u<<(23-i)))?8:4;
        symbols[i]=(rmt_symbol_word_t){.level0=1,.duration0=hi,.level1=0,.duration1=13-hi};
    }
    symbols[24]=(rmt_symbol_word_t){.duration0=1550,.duration1=1550};
    const rmt_transmit_config_t tx={.loop_count=0};
    esp_err_t r=rmt_transmit(ch,encoder,symbols,sizeof(symbols),&tx);
    return r==ESP_OK?rmt_tx_wait_all_done(ch,80):r;
}

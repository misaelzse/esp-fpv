"""Transform only the assembled, pinned USB receiver. Fail on an incompatible tree."""
import sys
from pathlib import Path

project=Path(sys.argv[1])
assert (project/'.lcd-build').is_file()
main=project/'main'

def change(path, before, after):
    raw=path.read_bytes()
    nl=b'\r\n' if b'\r\n' in raw else b'\n'
    left=before.encode().replace(b'\n',nl)
    right=after.encode().replace(b'\n',nl)
    if raw.count(left)!=1:
        raise ValueError(f'Incompatible {path.name}: {before[:60]}')
    path.write_bytes(raw.replace(left,right))

def interval(path,start,stop,text):
    s=path.read_text()
    change(path,s[s.index(start):s.index(stop,s.index(start))],text)

conf=project/'sdkconfig.defaults'
change(conf,'CONFIG_ESPTOOLPY_FLASHSIZE_8MB=y','CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y')
change(conf,'CONFIG_ESPTOOLPY_FLASHMODE_QIO=y','CONFIG_ESPTOOLPY_FLASHMODE_DIO=y')
with conf.open('a') as f:
    f.write('\nCONFIG_ESP_WIFI_NVS_ENABLED=n\nCONFIG_ESP_PHY_CALIBRATION_AND_DATA_STORAGE=n\nCONFIG_VFS_SUPPORT_IO=y\n')

modules=main/'CMakeLists.txt'
change(modules,'idf_component_register(', 'set(C5VRX_HWX lcd147)\nidf_component_register(')
change(modules,'"menu.c" "menu_ui.c" "menu_raster.c"','"lcd_menu.c"')
interval(modules,'        # USB video','        "board_temperature.c"', '''        "usb_port.c" "ring_source.c" "vidcap.c" "chroma.c" "vidrow.c"
        "panel.c" "drawing.c" "key.c" "light.c" "card_check.c"
        "lcd_receiver.c" "lcd_rows.c" "lcd_stream.c"
''')
change(modules,'esp_driver_tsens esp_timer','esp_driver_spi esp_driver_rmt esp_lcd sdmmc esp_driver_sdspi vfs esp_driver_tsens esp_timer')

# Do not erase factory NVS on a version mismatch or write receiver preferences.
interval(main/'rf.c','    esp_err_t err = nvs_flash_init();','    /* No esp_netif_init','    esp_err_t err;\n')
change(main/'rf.c','cfg.sta_disconnected_pm = false;', 'cfg.sta_disconnected_pm = false;\n    cfg.nvs_enable = 0;')
interval(main/'settings.c','    nvs_handle_t h;\n    esp_err_t err = nvs_open(NAMESPACE, NVS_READWRITE', '\n}\n\nvoid settings_save(', '    (void)key; (void)data; (void)size;\n    return false;')
# The LCD streams beside two 40 MHz PARLIO DMA channels. Give sampling first
# access to the shared DMA fabric. An LCD transfer can tolerate a pause.
change(main/'transport.c','#include "driver/parlio_rx.h"','#include "driver/parlio_rx.h"\n#include "hal/ahb_dma_ll.h"')
change(main/'transport.c','    const int rx_channel = s_rx_dma_ch;', '    const int rx_channel = s_rx_dma_ch;\n    ahb_dma_ll_rx_set_priority(&AHB_DMA,rx_channel,2);')
change(main/'transport.c','    const int tx_channel = s_tx_dma_ch;', '    const int tx_channel = s_tx_dma_ch;\n    ahb_dma_ll_tx_set_priority(&AHB_DMA,tx_channel,1);')
# No pad may drive the DAC or its optional sample clock, even on bad settings.
interval(main/'transport.c','    if (experimental_clock_d10()) {','    /* The driver owns','')
change(main/'experimental.c','bool experimental_clock_d10(void) { return s_clock_d10; }','bool experimental_clock_d10(void) { return false; }')
entry=main/'main.c'
change(entry,'#include "receiver.h"','#include "receiver.h"\n#include "lcd_receiver.h"')
change(entry,'    console_start();','    console_start();\n    lcd_receiver_init();')
change(entry,'    settings_load();','    settings_load();\n    (void)rf_set_channel(16u);')
change(entry,'    s_boot_stage = "ready";','    s_boot_stage = "ready";\n    lcd_receiver_ready();')
# The local receiver owns BOOT. Keep all other input in the existing control task.
control=main/'control.c'
change(control,'    unsigned settle = RETUNE_SETTLE_TICKS, btn = 0, boot_grace = 20, menu_idle = 0, menu_refresh = 0;', '    unsigned settle = RETUNE_SETTLE_TICKS, menu_idle = 0, menu_refresh = 0;')
change(control,'    bool long_fired = false, was_locked = false;','    bool was_locked = false;')
interval(control,'        /* BOOT button: short = next channel', '        if (s_menu_active) {\n            /* The dBm', '        if (menu_status_active() || menu_splash_active()) continue;\n')

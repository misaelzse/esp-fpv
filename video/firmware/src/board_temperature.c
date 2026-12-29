#include "board_temperature.h"
#include <math.h>
#include <stdbool.h>
#include <stdio.h>
#include "driver/temperature_sensor.h"

static bool ready(temperature_sensor_handle_t *sensor)
{
    static temperature_sensor_handle_t installed;
    static bool tried;
    if (!tried) {
        tried = true;
        const temperature_sensor_config_t config = TEMPERATURE_SENSOR_CONFIG_DEFAULT(20, 100);
        if (temperature_sensor_install(&config, &installed) == ESP_OK && temperature_sensor_enable(installed) != ESP_OK) {
            (void)temperature_sensor_uninstall(installed);
            installed = NULL;
        }
    }
    *sensor = installed;
    return installed != NULL;
}

void board_temperature_print(void)
{
    temperature_sensor_handle_t sensor;
    float celsius;
    if (ready(&sensor) && temperature_sensor_get_celsius(sensor, &celsius) == ESP_OK) printf("TEMP c=%ld\n", lroundf(celsius));
}

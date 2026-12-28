/* SPDX-License-Identifier: GPL-3.0-or-later
 * Adapted from reply_begin() in villimikko firmware-esp8266/reply.h.
 * The two integral tables can be tested without enabling a radio.
 */
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <math.h>

enum { KC = 16, UPD = 128 };
static inline void bench_chirps(bool mirror, uint8_t up[UPD], uint8_t down[UPD]) {
    float eu = 0, ed = 0;
    for (int j = 0; j < UPD; j++) {
        float f = (mirror ? -10.4f : 10.4f) * ((j + .5f) / UPD - .5f);
        float xu = KC + f + eu, xd = KC - f + ed;
        up[j] = (uint8_t)floorf(xu + .5f);
        down[j] = (uint8_t)floorf(xd + .5f);
        eu = xu - up[j];
        ed = xd - down[j];
    }
}

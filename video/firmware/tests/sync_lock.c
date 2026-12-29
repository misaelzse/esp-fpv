/* A short pulse at exactly the expected time must not establish horizontal sync. */
#include "check.h"
#include "vidcap.h"
#include <math.h>

static uint8_t ring[32768];
static uint32_t written;

static uint32_t position(void *ctx) { (void)ctx; return written; }

static bool idle(void *ctx)
{
    (void)ctx;
    written += 128;
    return true;
}

static unsigned sample(double x) { return (unsigned)(int)floor(x) & 15u; }

static bool locked(unsigned period, unsigned short_line, uint32_t start)
{
    const vc_source_t src = { ring, sizeof(ring) - 1, sizeof(ring), 0, position, idle, NULL };
    double phase = 0;
    for (unsigned k = 0; k < 12000; ++k) {
        const unsigned line = k < 400 ? 0 : (k - 400) / period + 1;
        const unsigned duration = (line - 1u) % 3u + 1u == short_line ? 96 : 188;
        const bool pulse = line && (k - 400) % period < duration;
        phase += (pulse ? -2.9 : -1.0) * (2.0 * M_PI / 40.0);
        ring[(start + k) & src.mask] = (uint8_t)(sample(5 * cos(phase)) << 4 | sample(5 * sin(phase)));
    }
    written = start + 8192;
    vc_config_t config;
    vc_default_config(&config);
    vc_tracker_t tracker;
    vc_tracker_init(&tracker, &src, &config);
    (void)vc_next_line(&tracker);
    return tracker.locked;
}

int main(void)
{
    vc_init();
    for (unsigned period = 2542; period <= 2560; period += 18) {
        CHECK(locked(period, 0, 0));
        CHECK(locked(period, 0, UINT32_MAX - 3999u));
        for (unsigned i = 1; i <= 3; ++i) CHECK(!locked(period, i, 0));
    }
    return check_result("horizontal sync pulse width");
}

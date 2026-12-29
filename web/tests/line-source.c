/* Generate a .stream with the receiver's line finder and packet writer.
 * The ring, USB capacity and elapsed time are simulated. No radio or USB access. */
#include <stdio.h>
#include <string.h>
#include "made_video.h"
#include "rawline.h"

typedef struct { double remaining, rate, last; unsigned count; } usb_t;
static rl_t stream;
static FILE *clock_file;

static bool write_line(void *ctx, const uint8_t *packet, size_t size)
{
    usb_t *usb = ctx;
    usb->remaining = fmin(3840, usb->remaining + (made_now_us - usb->last) * usb->rate);
    usb->last = made_now_us;
    if (usb->remaining < size) return false;
    usb->remaining -= size;
    if (fwrite(packet, 1, size, stdout) != size) exit(1);
    if (clock_file && fprintf(clock_file, "%.4f\n", made_now_us) < 0) exit(1);
    usb->count++;
    return true;
}

int main(int argc, char *argv[])
{
    if (argc != 6 && argc != 7) {
        fprintf(stderr, "Usage: line-source ntsc|pal coded|fine|samples duration_ms snr_dB kB_per_s [clock_file]\n");
        return 2;
    }
    const made_standard_t *standard = !strcmp(argv[1], "pal") ? &made_pal : &made_ntsc;
    if (standard != &made_pal && strcmp(argv[1], "ntsc")) return 2;
    rl_kind_t kind;
    if (!strcmp(argv[2], "coded")) kind = RL_CODED;
    else if (!strcmp(argv[2], "fine")) kind = RL_CODED_FINE;
    else if (!strcmp(argv[2], "samples")) kind = RL_EVERY_SAMPLE;
    else return 2;
    const double duration = atof(argv[3]), db = atof(argv[4]), rate = atof(argv[5]) / 1000;
    if (!(duration >= 25 && duration <= 60000 && db >= 5 && db <= 60 && rate > 0 && rate <= 3)) return 2;
    if (argc == 7 && !(clock_file = fopen(argv[6], "wx"))) return 2;
    vc_init();
    const vc_source_t src = made_start(standard, db, MADE_GAIN, true);
    vc_config_t config;
    vc_default_config(&config);
    usb_t usb = {.rate = rate, .last = made_now_us};
    rl_init(&stream, &src, &config, (vs_sink_t){write_line, &usb}, kind);
    for (const double end = made_now_us + duration * 1000; made_now_us < end;)
        (void)rl_step(&stream);
    return !usb.count || fflush(stdout) || (clock_file && fclose(clock_file));
}

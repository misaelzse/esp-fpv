/* In-memory 250 Hz test. The existing portable simulator supplies an
 * invented model, software clock and uplink. No hardware or files involved. */
#include <assert.h>
#include "board.h"
#include "lora_track.h"
#include "bench_telemetry.h"

#define RING_PAIRS LONG_PAIRS
#define BANK0 lower_bank
#define BANK1 upper_bank
typedef struct { int64_t start; unsigned split, end; } capture_t;
static int return_us;
static bool returns, bad_crc, wrong_profile, early_stop, strong;
static void radio_start(void) { prepare_rx(); lora_track_init(); }
static void calibrate_rx(void) { prepare_rx(); }
static void tune_rx(unsigned ch) { lo_move(ch+CHANNEL_ZERO_MHZ,400); }
static int usb_serial_jtag_read_bytes(void *b, size_t size, int ticks) {
    (void)b; (void)size; (void)ticks;
    return early_stop && now_us >= 190000;
}
static void add_return(double *re, double *im, double begin) {
    const double period = radio.clock_rate * PACKET_US;
    const int64_t n = (int64_t)llround((begin - radio.origin_us) / period);
    if (n<0 || n%TELEMETRY_RATIO || n*period+radio.origin_us < 4000000) return;
    const double at = radio.origin_us + (double)n*period + return_us;
    if (!is_heard(&radio,n,at,tuned_channel)) return;
    uint8_t pkt[8]={3,1,52,128,93,4,0,0};
    unsigned pos=(unsigned)(n/TELEMETRY_RATIO)%4;
    if (pos) {
        uint8_t body[15]={0xea,10,8,0,38,0,17,0,0,119,80};
        body[11]=bench_crc8(body+2,9);
        pkt[1]=2+4*(pos%3u);
        memcpy(pkt+2,body+5*(pos-1),5);
    }
    finish_packet(pkt,0);
    if (bad_crc) pkt[7]^=1;
    add_packet(re,im,RECORDING,at-begin,pkt);
}
static bool capture_window(int64_t when, capture_t *capture) {
    static double re[RECORDING], im[RECORDING];
    if (when > now_us) now_us = when;
    now_us += 2*drand48();
    memset(re,0,sizeof(re));
    memset(im,0,sizeof(im));
    transmit(&radio,now_us,RECORDING,tuned_channel,re,im);
    if (returns) add_return(re,im,now_us);
    *capture=(capture_t){(int64_t)now_us,LOWER_END,UPPER_END};
    for (unsigned i=0;i<RECORDING;i++) {
        uint32_t *bank=i<LOWER_END?BANK0:BANK1;
        bank[i%RING_PAIRS]=sample_word(re[i],im[i]);
    }
    now_us += 2010;
    return true;
}
static unsigned timed_filter(const iq_piece_t *pieces, unsigned n, bool mirror, iq16_t *out, unsigned *peak) {
    /* Full 16 MS/s capture + filtering takes about 4.5 ms on the C6. */
    for (unsigned j=0;j<n;++j) now_us += pieces[j].count*FILTER_US;
    return channel_filter(pieces,n,mirror,out,peak);
}
static bool timed_receive(const iq16_t *x,unsigned n,unsigned peak,int32_t *start,lora_frame_t *f) {
    now_us+=n>WHOLE_SAMPLES?DECODE_US:DECODE_PART_US;
    return lora_receive(x,n,peak,start,f);
}
static bool timed_find(const iq16_t *x,unsigned n,unsigned peak,int32_t *start) {
    now_us+=FIND_US;
    return lora_find(x,n,peak,start);
}
#define channel_filter timed_filter
#define lora_receive timed_receive
#define lora_find timed_find
#if defined(__APPLE__)
/* The macOS host SDK does not declare the ESP-IDF explicit_bzero helper. */
static void sim_wipe(void *bytes, size_t length) {
    volatile unsigned char *p = bytes;
    while (length--) *p++ = 0;
}
#define explicit_bzero sim_wipe
#endif
#include "listen.h"

int main(int argc, char **argv) {
    assert(argc==4);
    return_us=atoi(argv[3]);
    returns = !strcmp(argv[1],"both") || !strcmp(argv[1],"bad");
    bad_crc = !strcmp(argv[1],"bad");
    wrong_profile = !strcmp(argv[1],"other");
    early_stop = !strcmp(argv[1],"stop");
    strong = !strcmp(argv[1],"strong");
    srand48(7919*atoi(argv[2]));
    noise=4;
    memcpy(stored_uid,link_uid,sizeof(stored_uid));
    if (wrong_profile) stored_uid[3]^=0x0e;
    radio=(radio_t){.origin_us=-1.7e6-4e6*drand48(),.clock_rate=1-40e-6,
        .quiet_from_us=15e6,.quiet_to_us=18e6,.sync_packet=-1000,
        .sync_slot=(unsigned)(8*drand48())};
    if (strong) radio.ghost=.8; /* also heard on channels where nobody sends */
    elrs_hop_sequence(link_uid,radio.sequence);
    watch(strong?10:34); /* a search after the silence can take 10 s */
    assert(!outputs);
    if (early_stop) assert(now_us<260000);
}

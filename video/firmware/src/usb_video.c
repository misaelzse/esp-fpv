/* usb_video: rows of the received picture over the USB Serial/JTAG port.
 *
 * The receiver path (MODEM_DIAG -> PARLIO RX ring -> BitScrambler -> DAC)
 * stays as it is. A task reads the raw IQ ring behind the RX DMA
 * (ring_source.c), demodulates rows on the CPU (vidcap.c, vidrow.c, chroma.c)
 * and hands them as packets (vstream.c) to the USB port (usb_port.c). The
 * viewer on the other end of the cable puts the picture together. It can get
 * the signal of whole lines instead (rawline.c) and decode it by itself.
 *
 * Keys of the console: V video on/off, B 8-bit <-> 4-bit pixels, P next
 * picture size, p automatic size, t test picture, r coded lines or rows,
 * q the same with finer phases, w with every sample. */
#include "receiver.h"
#include <stdio.h>
#include <string.h>
#include "esp_heap_caps.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "rawline.h"
#include "ring_source.h"
#include "usb_port.h"
#include "vstream.h"

/* A locked video runs above every task that works longer than the ring holds, and blocks while the DMA fills it.
 * The search for a signal may take milliseconds and only uses spare CPU. */
#define USBV_PRIORITY 4
#define USBV_SEARCH_PRIORITY 1
#define USBV_WAIT_US 100                 /* a line lasts 64 us */
#define USBV_BUSY_US 3000                /* longest run without a pause for control, console and IDLE ... */
#define USBV_BUSY_STEP_US 500            /* whole lines: shorter by this in every second and third picture, or the pauses would
                                            always take the same rows */
#define USBV_PAUSE_US 400                /* ... which then get so much: the ring bridges it without losing a line */
#define USBV_BLANKING_BUSY_US 500        /* in the blanking a longer pause costs no row */
#define USBV_SHOWN_MS 3000u              /* a signal that fades is back sooner */
#define USBV_AUTO VM_SIZES               /* wished size: the automatic one */

/* Wishes of the console, applied by the video task between two lines. */
static volatile bool s_on, s_test;
static volatile enum { ROWS, LINES } s_shown;
static volatile rl_kind_t s_kind;       /* of the lines */
static const char *const kind_names[] = { "coded", "fine", "samples" };
static volatile bool s_four = true;      /* half the bytes, twice the pictures */
static volatile unsigned s_wish = USBV_AUTO;

static TaskHandle_t s_task;
static esp_timer_handle_t s_alarm;
static int64_t s_rested_us;              /* end of the last wait */
static volatile uint32_t s_locked_ms;    /* last time with a signal */
static vs_t *s_vs;
static rl_t *s_rl;

/* The last full second, for the console. */
static struct { uint32_t rows, tenths, kbytes, full, stale, followed, coasted, looks, misses; } s_rate;

static void usbv_alarm(void *arg)
{
    (void)arg;
    xTaskNotifyGive(s_task);
}

/* Leaves the CPU to the other tasks for a time below a tick. False when the DMA stands still. */
static bool usbv_pause(vc_source_t *src, uint32_t us)
{
    if (esp_timer_start_once(s_alarm, us) == ESP_OK) (void)ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(2));
    s_rested_us = esp_timer_get_time();
    return ring_source_rested(src);
}

static bool usbv_idle(void *ctx) { return s_on && usbv_pause(ctx, USBV_WAIT_US); }

static bool usbv_sink(void *ctx, const uint8_t *packet, size_t bytes)
{
    (void)ctx;
    return usb_port_write(packet, bytes);
}

static const char *size_name(unsigned wish) { return wish < VM_SIZES ? vm_sizes[wish].name : "auto"; }

static void print_format(const vs_t *vs, bool automatic)
{
    printf("USBVIDEO on %ux%u/%u %s mode=%s auto=%u test=%u\n", vs->size->width, vs->size->height_pal,
           vs->size->height_ntsc, vs->four_bit ? "4bit" : "8bit", vs->size->name, automatic, vs->trk.free_run);
}

/* Once a second: the numbers for the console, and the automatic size. */
static void every_second(vs_t *vs, vm_auto_t *choice, vc_counters_t *lines, vs_counters_t *sent)
{
    const vc_counters_t *l = &vs->trk.n;
    const vs_counters_t *n = &vs->n;
    const bool pal = vs->trk.std == VC_STD_PAL;
    const uint32_t bytes = n->bytes - sent->bytes;
    s_rate.rows = n->packets - sent->packets;
    s_rate.tenths = s_rate.rows * 10u / vm_height(vs->size, pal);
    s_rate.kbytes = bytes / 1000u;
    s_rate.full = n->full - sent->full;
    s_rate.stale = n->stale - sent->stale;
    s_rate.followed = l->lines - lines->lines;
    s_rate.coasted = l->coasted - lines->coasted;
    s_rate.looks = l->looks - lines->looks;
    s_rate.misses = l->edge_misses - lines->edge_misses;
    *lines = *l;
    *sent = *n;
    if (s_wish == USBV_AUTO) (void)vm_auto_second(choice, s_rate.rows, bytes, pal, vs->four_bit);
}

/* After every line: the priority that the state of the tracker asks for, and the pauses for the other tasks.
 * line: result of the step. blanking: a longer pause costs nothing now. busy_us: longest run without a pause. */
static void rest(const vc_tracker_t *trk, vc_source_t *src, int line, bool blanking, int64_t busy_us)
{
    const UBaseType_t wanted = trk->locked ? USBV_PRIORITY : USBV_SEARCH_PRIORITY;
    if (wanted != uxTaskPriorityGet(NULL)) vTaskPrioritySet(NULL, wanted);
    const int64_t now = esp_timer_get_time();
    if (trk->locked) s_locked_ms = (uint32_t)(now / 1000);
    TickType_t sleep = 0;
    if (line < 0 && line != VC_NO_ROW) {
        /* Transport stopped (menu, calibration), or no sync yet: try again soon. */
        sleep = line == VC_ERR_STALLED ? pdMS_TO_TICKS(5) : 1;
    } else if (blanking) {
        sleep = 1;
    } else if (now - s_rested_us > busy_us) {
        (void)usbv_pause(src, USBV_PAUSE_US);
    }
    if (!sleep) return;
    usb_port_flush();
    vTaskDelay(sleep);
    s_rested_us = esp_timer_get_time();
    (void)ring_source_rested(src);
}

static bool long_awake(void) { return esp_timer_get_time() - s_rested_us > USBV_BLANKING_BUSY_US; }

/* Once a second: the numbers for the console. */
static void count_lines(const rl_t *rl, rl_counters_t *sent, uint32_t *followed)
{
    const uint32_t rows = vc_height(&rl->trk);
    s_rate.rows = rl->n.packets - sent->packets;
    s_rate.tenths = rows ? s_rate.rows * 10u / rows : 0u;
    s_rate.kbytes = (rl->n.bytes - sent->bytes) / 1000u;
    s_rate.stale = rl->n.stale - sent->stale;
    s_rate.followed = rl->trk.n.lines - *followed;
    *sent = rl->n;
    *followed = rl->trk.n.lines;
}

/* Whole lines of the signal, until the console switches the video off or another kind on. */
static void usbv_run_lines(rl_t *rl, rl_kind_t kind)
{
    vc_source_t src = { .idle = usbv_idle };
    ring_source_init(&src);
    vc_config_t cfg;
    vc_default_config(&cfg);
    rl_init(rl, &src, &cfg, (vs_sink_t){ usbv_sink, NULL }, kind);
    s_rl = rl;
    printf("USBVIDEO on lines=%s\n", kind_names[kind]);
    rl_counters_t sent = rl->n;
    uint32_t followed = 0;
    memset(&s_rate, 0, sizeof(s_rate));
    int64_t second = s_rested_us = esp_timer_get_time();
    while (s_on && s_shown == LINES && s_kind == kind) {
        const int line = rl_step(rl);
        rest(&rl->trk, &src, line, line != VC_ERR_STALLED && long_awake() && rl_time_to_sleep(rl),
             USBV_BUSY_US - (int64_t)(rl->trk.field / 2u % 3u) * USBV_BUSY_STEP_US);
        const int64_t now = esp_timer_get_time();
        if (now - second >= 1000000) {
            second = now;
            count_lines(rl, &sent, &followed);
        }
    }
    s_rl = NULL;
}

/* Rows, until the console switches the video off, another kind on, or the test picture on or off. */
static void usbv_run(vs_t *vs, vm_auto_t *choice)
{
    vc_source_t src = { .idle = usbv_idle };
    ring_source_init(&src);
    const bool test = s_test;
    unsigned wish = s_wish;
    vc_config_t cfg;
    vc_default_config(&cfg);
    vs_init(vs, &src, &cfg, (vs_sink_t){ usbv_sink, NULL },
            &vm_sizes[wish == USBV_AUTO ? choice->size : wish], s_four, test);
    bool answer = true;                      /* also to a wish that leaves the size as it is */
    memset(&s_rate, 0, sizeof(s_rate));
    s_vs = vs;
    vc_counters_t lines = vs->trk.n;
    vs_counters_t sent = vs->n;
    int64_t second = s_rested_us = esp_timer_get_time();
    while (s_on && s_shown == ROWS && s_test == test) {
        if (s_wish != wish) {
            wish = s_wish;
            vm_auto_init(choice);
            answer = true;
        }
        const vm_size_t *size = &vm_sizes[wish == USBV_AUTO ? choice->size : wish];
        const bool four_bit = s_four;
        if (size != vs->size || four_bit != vs->four_bit) {
            vs_set_format(vs, size, four_bit);
            answer = true;
        }
        if (answer) print_format(vs, wish == USBV_AUTO);
        answer = false;
        const int line = vs_step(vs);
        rest(&vs->trk, &src, line, line != VC_ERR_STALLED && long_awake() && vs_time_to_sleep(vs), USBV_BUSY_US);
        const int64_t now = esp_timer_get_time();
        if (now - second >= 1000000) {
            second = now;
            every_second(vs, choice, &lines, &sent);
        }
    }
    s_vs = NULL;
}

/* Internal memory for a stream. Without it the video goes off. */
static void *take_memory(size_t bytes)
{
    void *const memory = heap_caps_malloc(bytes, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (memory) return memory;
    printf("USBVIDEO refused memory need=%u free=%u dump=%u\n", (unsigned)bytes,
           (unsigned)heap_caps_get_free_size(MALLOC_CAP_INTERNAL), flightlog_dumping());
    s_on = false;
    return NULL;
}

static void show_rows(void)
{
    vs_t *const vs = take_memory(sizeof(*vs));
    if (!vs) return;
    vm_auto_t choice;
    vm_auto_init(&choice);
    while (s_on && s_shown == ROWS) usbv_run(vs, &choice);
    usb_port_flush();
    vTaskDelay(pdMS_TO_TICKS(20));            /* the console may still be reading its counters */
    if (!s_on)
        printf("USBVIDEO off frames=%lu packets=%lu kB=%lu\n", (unsigned long)vs->n.pictures,
               (unsigned long)vs->n.packets, (unsigned long)(vs->n.bytes / 1000u));
    heap_caps_free(vs);
}

static void show_lines(void)
{
    rl_t *const rl = take_memory(sizeof(*rl));
    if (!rl) return;
    while (s_on && s_shown == LINES) usbv_run_lines(rl, s_kind);
    usb_port_flush();
    vTaskDelay(pdMS_TO_TICKS(20));
    if (!s_on)
        printf("USBVIDEO off frames=0 packets=%lu kB=%lu\n", (unsigned long)rl->n.packets,
               (unsigned long)(rl->n.bytes / 1000u));
    heap_caps_free(rl);
}

static void usbv_task(void *arg)
{
    (void)arg;
    vc_init();
    for (;;) {
        if (!s_on) {
            ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
            continue;
        }
        if (!usb_port_open()) {
            printf("USBVIDEO refused port free=%u dump=%u\n",
                   (unsigned)heap_caps_get_free_size(MALLOC_CAP_INTERNAL), flightlog_dumping());
            s_on = false;
            continue;
        }
        usb_port_allow_reset(false);          /* a program that opens the port again must not stop the picture */
        while (s_on) {
            if (s_shown == ROWS) show_rows();
            else show_lines();
        }
        usb_port_allow_reset(true);
    }
}

void usb_video_toggle(void)
{
    s_on = !s_on;
    if (s_on && s_task) xTaskNotifyGive(s_task);
}

bool usb_video_running(void) { return s_on; }

bool usb_video_showing(void)
{
    return s_on && (uint32_t)(esp_timer_get_time() / 1000) - s_locked_ms < USBV_SHOWN_MS;
}

void usb_video_toggle_depth(void)
{
    s_four = !s_four;
    if (!s_on) printf("USBVIDEO depth=%s (V to start)\n", s_four ? "4bit" : "8bit");
}

static void wish_size(unsigned wish)
{
    s_wish = wish;
    if (!s_on) printf("USBVIDEO size=%s (V to start)\n", size_name(wish));
}

void usb_video_next_size(void) { wish_size((s_wish + 1u) % (USBV_AUTO + 1u)); }

void usb_video_auto_size(void) { wish_size(USBV_AUTO); }

void usb_video_toggle_test(void)
{
    s_test = !s_test;
    if (!s_on) printf("USBVIDEO test=%u (V to start)\n", s_test);
}

static void toggle_lines(rl_kind_t kind)
{
    const bool off = s_shown == LINES && s_kind == kind;
    s_kind = kind;
    s_shown = off ? ROWS : LINES;
    if (!s_on) printf("USBVIDEO lines=%s (V to start)\n", off ? "off" : kind_names[kind]);
}

void usb_video_toggle_coded_lines(void) { toggle_lines(RL_CODED); }

void usb_video_toggle_fine_lines(void) { toggle_lines(RL_CODED_FINE); }

void usb_video_toggle_sample_lines(void) { toggle_lines(RL_EVERY_SAMPLE); }

static void print_lines(const rl_t *rl)
{
    const vc_counters_t *n = &rl->trk.n;
    printf("USBVIDEO on std=%s lines=%s packets=%lu kB=%lu rounds=%lu stale=%lu lines=%lu rows=%lu coasted=%lu "
           "misses=%lu locks=%lu lost=%lu overruns=%lu skipped=%lu work=%lu sync_q8=%ld blank_q8=%ld\n",
           rl->trk.std == VC_STD_PAL ? "PAL" : rl->trk.std == VC_STD_NTSC ? "NTSC" : "?", kind_names[rl->kind],
           (unsigned long)rl->n.packets, (unsigned long)(rl->n.bytes / 1000u), (unsigned long)rl->n.rounds,
           (unsigned long)rl->n.stale, (unsigned long)n->lines, (unsigned long)n->rows, (unsigned long)n->coasted,
           (unsigned long)n->edge_misses, (unsigned long)n->locks, (unsigned long)n->lost, (unsigned long)n->overruns,
           (unsigned long)rl->n.skipped, (unsigned long)rl->work, (long)rl->trk.sync_q8, (long)rl->trk.blank_q8);
    printf("USBVIDEO_RATE lines=%s rows=%lu pictures=%lu.%lu kBps=%lu stale=%lu followed=%lu exact=%u\n",
           kind_names[rl->kind], (unsigned long)s_rate.rows, (unsigned long)(s_rate.tenths / 10u),
           (unsigned long)(s_rate.tenths % 10u), (unsigned long)s_rate.kbytes, (unsigned long)s_rate.stale,
           (unsigned long)s_rate.followed, ring_source_exact());
}

void usb_video_print(void)
{
    const rl_t *rl = s_rl;
    if (rl) {
        print_lines(rl);
        return;
    }
    const vs_t *vs = s_vs;
    if (!vs) {
        printf("USBVIDEO off depth=%s size=%s test=%u\n", s_four ? "4bit" : "8bit", size_name(s_wish), s_test);
        return;
    }
    const vc_counters_t *n = &vs->trk.n;
    /* Read before the first line is printed: the video may be switched off meanwhile. */
    const char *const mode = vs->size->name;
    const bool test = vs->trk.free_run;
    const uint32_t color = vs->n.color;
    printf("USBVIDEO on std=%s depth=%s frames=%lu packets=%lu kB=%lu lines=%lu rows=%lu coasted=%lu "
           "misses=%lu fields=%lu locks=%lu lost=%lu overruns=%lu row_cost=%lu sync_q8=%ld blank_q8=%ld\n",
           vs->trk.std == VC_STD_PAL ? "PAL" : vs->trk.std == VC_STD_NTSC ? "NTSC" : "?", vs->four_bit ? "4bit" : "8bit",
           (unsigned long)vs->n.pictures, (unsigned long)vs->n.packets, (unsigned long)(vs->n.bytes / 1000u),
           (unsigned long)n->lines, (unsigned long)n->rows, (unsigned long)n->coasted,
           (unsigned long)n->edge_misses, (unsigned long)n->fields, (unsigned long)n->locks,
           (unsigned long)n->lost, (unsigned long)n->overruns, (unsigned long)vs->trk.row_cost,
           (long)vs->trk.sync_q8, (long)vs->trk.blank_q8);
    printf("USBVIDEO_RATE mode=%s auto=%u test=%u rows=%lu pictures=%lu.%lu kBps=%lu full=%lu stale=%lu "
           "followed=%lu coasted=%lu looks=%lu misses=%lu color=%lu exact=%u anchors=%lu\n", mode, s_wish == USBV_AUTO, test,
           (unsigned long)s_rate.rows, (unsigned long)(s_rate.tenths / 10u), (unsigned long)(s_rate.tenths % 10u),
           (unsigned long)s_rate.kbytes, (unsigned long)s_rate.full, (unsigned long)s_rate.stale,
           (unsigned long)s_rate.followed, (unsigned long)s_rate.coasted, (unsigned long)s_rate.looks,
           (unsigned long)s_rate.misses, (unsigned long)color, ring_source_exact(),
           (unsigned long)ring_source_anchors());
}

void usb_video_start(void)
{
    const esp_timer_create_args_t alarm = { .callback = usbv_alarm, .name = "usb_video" };
    ESP_ERROR_CHECK(esp_timer_create(&alarm, &s_alarm));
    ESP_ERROR_CHECK(xTaskCreate(usbv_task, "usb_video", 5120, NULL, USBV_SEARCH_PRIORITY, &s_task) == pdPASS ? ESP_OK :
                    ESP_ERR_NO_MEM);
}

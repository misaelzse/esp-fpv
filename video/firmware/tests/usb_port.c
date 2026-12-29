/* The USB port of console and video: what the program at the other end of the cable gets, and when; a port that nobody
 * reads; other events of the controller; the stop before a restart. The controller is made up. */
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>
#include "check.h"
#include "made_usb.h"
#include "usb_port.h"
#ifdef LCD_LOCAL_STORAGE
#include "lcd_media_tx.h"
#include <stdio.h>
#endif

#define PACKET 64u
#define ROW 92u
#define EMPTY USB_SERIAL_JTAG_INTR_SERIAL_IN_EMPTY
#define POLL USB_SERIAL_JTAG_INTR_TOKEN_REC_IN_EP1
#define LEFT_BY_THE_LOADER (1u << 2)

int __wrap_usb_serial_jtag_write_bytes(const void *text, size_t bytes, TickType_t ticks);
int __real_usb_serial_jtag_write_bytes(const void *text, size_t bytes, TickType_t ticks);

static struct {
    uint32_t enabled, raised;           /* events that interrupt, and those that have come */
    void (*handler)(void *);
    uint32_t enabled_at_alloc;
    made_usb_t bytes[PACKET + 1];       /* the FIFO; the last place takes what it cannot */
    unsigned filled;
    bool closed;                        /* the packet waits for the computer */
    bool critical, driver, vfs;
    bool stuck, busy;
    unsigned recoveries, spurious;
} s_usb = { .enabled = LEFT_BY_THE_LOADER, .raised = EMPTY };

static int64_t s_now_us = 1000000;
static uint8_t s_received[1u << 20];
static uint32_t s_bytes, s_ends;
static uint32_t s_spoiled;              /* bytes written into a FIFO that had no room or waited for the computer */
static int64_t s_end_us, s_longest_us;  /* the last end of a transfer, and the longest time between two */
static unsigned s_delays, s_by_driver;

static void interrupt(void)
{
    unsigned budget = 32;
    while (!s_usb.critical && s_usb.handler && (s_usb.enabled & s_usb.raised)) {
        if (!budget--) { CHECK(false); return; }
        s_usb.handler(NULL);
    }
}

/* The computer asks for a packet. */
static void read_packet(void)
{
    s_usb.raised |= POLL;
    interrupt();
    if (s_usb.stuck || s_usb.busy || (!s_usb.closed && s_usb.filled < PACKET)) return;
    for (unsigned k = 0; k < s_usb.filled; ++k) s_received[s_bytes++] = (uint8_t)s_usb.bytes[k].ep1.val;
    if (s_usb.filled < PACKET) {
        ++s_ends;
        if (s_now_us - s_end_us > s_longest_us) s_longest_us = s_now_us - s_end_us;
        s_end_us = s_now_us;
    }
    s_usb.filled = 0;
    s_usb.closed = false;
    s_usb.raised |= EMPTY;
    interrupt();
}

static void read_all(void) { for (unsigned k = 0; k < 200; ++k) read_packet(); }

made_usb_t *made_usb(void)
{
    if (!s_usb.stuck && !s_usb.busy && !s_usb.closed && s_usb.filled < PACKET) return &s_usb.bytes[s_usb.filled++];
    ++s_spoiled;
    return &s_usb.bytes[PACKET];
}

void usb_serial_jtag_ll_ena_intr_mask(uint32_t mask) { s_usb.enabled |= mask; }
void usb_serial_jtag_ll_disable_intr_mask(uint32_t mask) { s_usb.enabled &= ~mask; }
void usb_serial_jtag_ll_clr_intsts_mask(uint32_t mask) { s_usb.raised &= ~mask; }
uint32_t usb_serial_jtag_ll_get_intsts_mask(void) { return s_usb.enabled & s_usb.raised; }
unsigned made_in_state(void) { return s_usb.busy || s_usb.closed || s_usb.filled >= PACKET ? 2 : 1; }
int usb_serial_jtag_ll_txfifo_writable(void) { return !s_usb.stuck && !s_usb.closed && s_usb.filled < PACKET; }
void usb_serial_jtag_ll_txfifo_flush(void)
{
    if (s_usb.stuck && made_in_state() == 1) s_usb.stuck = false, ++s_usb.recoveries;
    else if (s_usb.busy || s_usb.closed) ++s_usb.spurious;
    s_usb.closed = true;
}
int usb_serial_jtag_ll_read_rxfifo(uint8_t *key, uint32_t bytes) { *key = 'V'; return (int)bytes; }
bool usb_serial_jtag_is_driver_installed(void) { return s_usb.driver; }
void usb_serial_jtag_vfs_use_driver(void) { s_usb.vfs = true; }

esp_err_t esp_intr_alloc(int source, int flags, void (*handler)(void *), void *arg, void *handle)
{
    (void)source, (void)arg, (void)handle;
    CHECK(flags & ESP_INTR_FLAG_IRAM);
    s_usb.handler = handler;
    s_usb.enabled_at_alloc = s_usb.enabled;
    return ESP_OK;
}

void *heap_caps_malloc(size_t bytes, uint32_t caps)
{
    CHECK(caps & MALLOC_CAP_INTERNAL);                    /* the interrupt reads it while the cache is closed */
    return malloc(bytes);
}
void heap_caps_free(void *memory) { free(memory); }

int64_t esp_timer_get_time(void) { return s_now_us; }
void vTaskDelay(TickType_t ticks)
{
    s_delays += ticks;
#ifdef LCD_LOCAL_STORAGE
    s_now_us += ticks * 1000; /* also advance the bounded media timeout */
#endif
}
void made_enter_critical(void) { s_usb.critical = true; }
void made_exit_critical(void)
{
    s_usb.critical = false;
    interrupt();
}

int __real_usb_serial_jtag_write_bytes(const void *text, size_t bytes, TickType_t ticks)
{
    (void)text, (void)ticks;
    ++s_by_driver;
    return (int)bytes;
}

static bool print(const char *text) { return __wrap_usb_serial_jtag_write_bytes(text, strlen(text), 5) == (int)strlen(text); }

static void forget_received(void)
{
    read_all();
    s_bytes = s_ends = 0;
    s_end_us = s_now_us;
    s_longest_us = 0;
}

/* Text of the ROM is still in the FIFO, and the loader has left one of its events on. */
static void test_open(void)
{
    s_usb.driver = true;
    CHECK(!usb_port_open() && !usb_port_is_open() && !s_usb.handler);
    s_usb.driver = false;
    CHECK(print("before") && s_by_driver == 1);
    memset(s_usb.bytes, 0, sizeof(s_usb.bytes));
    s_usb.filled = 10;
    s_usb.closed = true;
    CHECK(usb_port_open() && usb_port_is_open() && s_usb.vfs);
    CHECK(s_usb.enabled_at_alloc == 0 && s_usb.enabled == 0);
    CHECK(print("hello\n") && s_by_driver == 1);
    read_all();
    CHECK(s_bytes == 16 && !memcmp(s_received + 10, "hello\n", 6));
    CHECK(!(s_usb.enabled & EMPTY));                      /* nothing to send: no interrupt */
}

/* Rows and lines of text arrive whole, in the order of their calls, and a transfer ends every 4 ms. */
static void test_rows_and_text(void)
{
    static uint8_t expected[sizeof(s_received)];
    uint32_t put = 0;
    uint8_t row[ROW];
    forget_received();
    for (unsigned k = 0; k < 7200; ++k) {
        s_now_us += 139;
        for (unsigned j = 0; j < ROW; ++j) row[j] = (uint8_t)(k * 31u + j);
        if (usb_port_write(row, ROW)) memcpy(expected + put, row, ROW), put += ROW;
        if (k % 90 == 0 && print("STATUS ")) memcpy(expected + put, "STATUS ", 7), put += 7;
        for (unsigned packets = (unsigned)rand() % 5u; packets; --packets) read_packet();
    }
    CHECK(put > 7200u * ROW * 9u / 10u);
    CHECK(s_ends >= 230 && s_longest_us < 6000);
    usb_port_flush();
    read_all();
    CHECK(s_bytes == put && !memcmp(s_received, expected, put));
}

static void test_flush_sends_the_rest(void)
{
    const uint8_t row[ROW] = {1};
    s_now_us += 10000;
    CHECK(usb_port_write(row, ROW));                      /* ends a transfer: the last one is long ago */
    forget_received();
    CHECK(usb_port_write(row, ROW));
    read_all();
    CHECK(s_bytes == PACKET && s_ends == 0);
    usb_port_flush();
    read_all();
    CHECK(s_bytes == ROW && s_ends == 1);
}

/* Rows are refused, the console still has its room, and then it gives up after its time. */
static void test_nobody_reads(void)
{
    const uint8_t row[ROW] = {1};
    forget_received();
    unsigned rows = 0;
    while (rows < 1000 && usb_port_write(row, ROW)) ++rows;
#ifdef LCD_LOCAL_STORAGE
    CHECK(rows >= 19 && rows <= 20); // 2 KiB, 256 bytes reserved, one packet in flight
#else
    CHECK(rows > 30 && rows < 50);
#endif
    s_delays = 0;
    unsigned lines = 0;
    while (lines < 1000 && print("0123456789\n")) ++lines;
    CHECK(lines >= 256 / 11 && lines < 40);
#ifdef LCD_LOCAL_STORAGE
    CHECK(s_delays == 4);
#else
    CHECK(s_delays == 5);
#endif
    read_all();
    CHECK(s_bytes == rows * ROW + lines * 11u && usb_port_write(row, ROW));
}

/* A stop lasts until the restart of the chip, so each case has a process of its own. */
static void test_stop(bool while_sending)
{
    const uint8_t row[ROW] = {1};
    forget_received();
    if (while_sending) CHECK(usb_port_write(row, ROW));
    usb_port_stop();
    s_now_us += 10000;
    (void)usb_port_write(row, ROW);
    CHECK(print("late\n"));
    usb_port_flush();
    CHECK(!(s_usb.enabled & EMPTY));
    read_all();
    CHECK(s_bytes <= while_sending * PACKET);             /* what was in the FIFO already */
}

/* The hardware may be idle but not writable after a reset. No new EMPTY
 * event arrives until the host polls and the old transfer is finished. */
static void test_resume(bool frees_itself)
{
    usb_port_flush();
    forget_received();
    uint8_t row[ROW];
    for (unsigned i = 0; i < ROW; ++i) row[i] = (uint8_t)(127u - i);
    const unsigned before = s_usb.recoveries;
    s_usb.stuck = true;
    s_usb.raised |= EMPTY | POLL;       /* stale token belongs to the previous connection */
    CHECK(usb_port_write(row, ROW));
    usb_port_flush();
    CHECK(s_usb.stuck && !s_usb.filled && before == s_usb.recoveries);
    if (frees_itself) s_usb.stuck = false;
    read_all();
    CHECK(s_bytes == ROW && !memcmp(s_received, row, ROW));
    CHECK(s_usb.recoveries == before + !frees_itself);
    CHECK(!(s_usb.enabled & (EMPTY | POLL)));
    CHECK(!s_usb.spurious && !s_spoiled);
}

/* Tokens coalesced with EMPTY, old events after reconnect, and a FIFO
 * that is busy but not stuck. Exercise shorts and a full packet with ZLP. */
static void test_busy_and_reconnect(void)
{
    static const size_t lengths[] = {1, 63, 64, 65, 92, 132, 172, 332};
    uint8_t row[332];
    for (unsigned n = 0; n < 2048; ++n) {
        forget_received();
        const size_t size = lengths[(n >> 2) % 8];
        for (size_t j = 0; j < size; ++j) row[j] = (uint8_t)(n + j);
        const unsigned old = s_usb.recoveries;
        const bool busy = !(n & 1u), simultaneous = n & 2u;
        s_usb.busy = busy;
        s_usb.stuck = !busy;
        s_usb.raised |= POLL | EMPTY;
        CHECK(usb_port_write(row, size));
        usb_port_flush();
        CHECK(!s_usb.filled && !s_bytes && s_usb.recoveries == old);
        if (busy) {
            read_packet();
            CHECK(!s_usb.filled && s_usb.recoveries == old);
            s_usb.busy = false;
            s_usb.raised |= EMPTY;
        }
        if (simultaneous) s_usb.raised |= EMPTY;
        read_all();
        CHECK(!s_usb.stuck && !s_usb.spurious && !s_spoiled);
        CHECK(s_bytes == size && !memcmp(s_received, row, size));
        CHECK(s_usb.recoveries == old + !busy);
        CHECK(!s_usb.enabled && s_ends == 1u + !busy);
    }
}

static void test_stop_during_recovery(void)
{
    forget_received();
    s_usb.stuck = true;
    s_usb.raised |= EMPTY;
    CHECK(print("probe\n"));
    CHECK(s_usb.enabled & POLL);
    usb_port_stop();
    CHECK(!s_usb.enabled);
    read_all();
    CHECK(s_usb.stuck && !s_bytes);
}

#ifdef LCD_LOCAL_STORAGE
// A scan steps directly after the RF driver's own message. Drain the
// endpoint only after both notifications and compare all bytes in order.
static void test_channel_steps(void)
{
    forget_received();
    char expected[8192];
    size_t total = 0;
    for (unsigned i=0; i<48; ++i) {
        char rf[60], step[64], map[68];
        char band="RABEFL"[i/8];
        unsigned number=i%8+1;
        snprintf(rf,sizeof rf,"[CHANNEL] %c%u selected at step %02u of the sweep\n",band,number,i);
        snprintf(step,sizeof step,"\nLCD_STEP chan=%c%u mhz=%u\n",band,number,5700+i);
        snprintf(map,sizeof map,"\nLCD_MAP seen=%012llx hits=000000000000\n",(1ull<<i)-1);
        CHECK(print(rf));
        CHECK(media_status(step,(unsigned)strlen(step)));usb_port_flush();
        CHECK(media_status(map,(unsigned)strlen(map)));usb_port_flush();
        int n=snprintf(expected+total,sizeof expected-total,"%s%s%s",rf,step,map);
        CHECK(n>0 && (size_t)n<sizeof expected-total);
        total+=(size_t)n;
        if (i%5==4) read_all();
        s_now_us+=185000;
    }
    read_all();
    CHECK(total==s_bytes&&!memcmp(expected,s_received,total));
    puts("ok   LCD USB ring, 48 scan steps and bitmaps after channel messages");
}
#endif

int main(void)
{
    srand(1);
    test_open();
#ifdef LCD_LOCAL_STORAGE
    test_channel_steps();
#endif
    test_rows_and_text();
    test_flush_sends_the_rest();
    test_nobody_reads();
    test_resume(false);
    test_resume(true);
    test_busy_and_reconnect();
    CHECK(s_spoiled == 0);
    fflush(stdout);
    if (!fork()) {
        test_stop_during_recovery();
        return s_failures != 0;
    }
    int recovery = 1;
    CHECK(wait(&recovery) > 0 && recovery == 0);
    fflush(stdout);
    if (!fork()) {
        test_stop(true);
        return s_failures != 0;
    }
    int other = 1;
    CHECK(wait(&other) > 0 && other == 0);
    test_stop(false);
    return check_result("USB port of console and video");
}

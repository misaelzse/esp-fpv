/* The packets of the USB video: their format, how the rows of a picture share the fields, what happens to rows that
 * find no room, and changes of size. */
#include <string.h>
#include "check.h"
#include "made_video.h"
#include "vstream.h"

typedef struct {
    double room, rate;            /* bytes free now; bytes a microsecond */
    double at_us;
    bool closed;                  /* nobody reads the port */
    unsigned packets, color_rows;
    double oldest_us;             /* longest time from the sync edge to the port */
    unsigned rows[VS_ROWS_MAX];
    uint8_t last[VS_PACKET_MAX];
    size_t last_bytes;
    const vs_t *stream;
} port_t;

/* Bit by bit from the definition, to compare with the table of the firmware. */
static uint16_t slow_crc(const uint8_t *p, size_t n)
{
    unsigned crc = 0xFFFF;
    while (n--) {
        crc ^= (unsigned)*p++ << 8;
        for (int k = 0; k < 8; ++k) crc = (crc & 0x8000u ? crc << 1 ^ 0x1021u : crc << 1) & 0xFFFFu;
    }
    return (uint16_t)crc;
}

static unsigned u16(const uint8_t *p) { return p[0] | (unsigned)p[1] << 8; }

static bool port_write(void *ctx, const uint8_t *packet, size_t bytes)
{
    port_t *port = ctx;
    made_pass(1.0);
    port->room += (made_now_us - port->at_us) * (port->closed ? 0 : port->rate);
    if (port->room > 2048.0) port->room = 2048.0;
    port->at_us = made_now_us;
    if ((double)bytes > port->room) return false;
    port->room -= (double)bytes;
    if (packet[2] & VS_FLAG_COLOR) {                              /* it follows the brightness of the same row */
        CHECK(bytes == VS_COLOR_PACKET && u16(packet + 4) == u16(port->last + 4));
        CHECK(packet[2] == (port->last[2] | VS_FLAG_COLOR));
        ++port->color_rows;
        return true;
    }
    memcpy(port->last, packet, bytes);
    port->last_bytes = bytes;
    ++port->packets;
    ++port->rows[u16(packet + 4)];
    const double age = made_now_us - port->stream->trk.at / MADE_RATE;
    if (age > port->oldest_us) port->oldest_us = age;
    return true;
}

static void check_packet(const port_t *port, const vm_size_t *size, bool four_bit)
{
    const uint8_t *p = port->last;
    const size_t payload = four_bit ? size->width / 2u : size->width;
    CHECK(port->last_bytes == 10u + payload + 2u);
    CHECK(p[0] == 0xC5 && p[1] == 0x56);
    CHECK((p[2] & ~VS_FLAG_LOWER) == (four_bit ? 1 : 0));                            /* NTSC */
    CHECK(u16(p + 4) < u16(p + 8));
    CHECK(u16(p + 6) == size->width && u16(p + 8) == size->height_ntsc);
    CHECK(u16(p + 10 + payload) == slow_crc(p + 2, 8u + payload));
}

static vs_t s_stream;
static port_t s_port;

static void begin(double rate, unsigned size, bool four_bit, bool test)
{
    static vc_source_t src;
    src = made_start(&made_ntsc, 31, MADE_ALONE, false);
    vc_config_t cfg;
    vc_default_config(&cfg);
    s_port = (port_t){ .room = 2048.0, .rate = rate, .at_us = made_now_us, .stream = &s_stream };
    vs_init(&s_stream, &src, &cfg, (vs_sink_t){ port_write, &s_port }, &vm_sizes[size], four_bit, test);
}

/* The fields that share a picture, and the rest of the one it begins in. */
static double one_picture_ms(const vm_size_t *size) { return 20.0 * (size->spread + 1u); }

static void run_ms(double ms)
{
    for (const double end = made_now_us + ms * 1000.0; made_now_us < end;) (void)vs_step(&s_stream);
}

static void test_checksum(void)
{
    CHECK(vs_crc16((const uint8_t *)"123456789", 9) == 0x29B1);
    uint8_t data[330];
    for (unsigned k = 0; k < sizeof(data); ++k) data[k] = (uint8_t)(k * 167u + 13u);
    for (size_t n = 0; n <= sizeof(data); n += 11) CHECK(vs_crc16(data, n) == slow_crc(data, n));
}

static void test_format_of_every_size(void)
{
    for (unsigned size = 0; size < VM_SIZES; ++size)
        for (int four_bit = 0; four_bit < 2; ++four_bit) {
            begin(100.0, size, four_bit, true);
            run_ms(one_picture_ms(&vm_sizes[size]));
            CHECK(s_port.packets > 100);
            check_packet(&s_port, &vm_sizes[size], four_bit);
            for (unsigned row = 0; row < vm_sizes[size].height_ntsc; ++row) CHECK(s_port.rows[row] > 0);
        }
}

/* A port that takes a tenth of the rows: every row still comes. */
static void test_slow_port_starves_no_row(void)
{
    begin(.45, VM_SHARP, false, true);
    run_ms(3000);
    unsigned least = UINT32_MAX, most = 0;
    for (unsigned row = 0; row < 240; ++row) {
        if (s_port.rows[row] < least) least = s_port.rows[row];
        if (s_port.rows[row] > most) most = s_port.rows[row];
    }
    CHECK(least >= 4);
    printf("slow port: each row came %u to %u times\n", least, most);
    CHECK(least * 240u * 4u >= s_port.packets * 3u);              /* three quarters of the average, at least */
    CHECK(s_stream.n.full > s_stream.n.packets);                  /* passed over, not demodulated */
    CHECK(s_stream.trk.n.rows <= s_stream.n.packets + 1u + s_stream.n.stale);
}

/* Rows never queue up: the one packet that waits is given up after 2 ms, and the first row after a pause is new. */
static void test_old_rows_are_dropped(void)
{
    begin(1.0, VM_FAST, true, true);
    run_ms(50);
    CHECK(s_stream.n.stale == 0);
    s_port.closed = true;
    run_ms(200);
    CHECK(s_stream.n.stale >= 20);
    CHECK(s_stream.n.full > 1000);
    CHECK(s_stream.trk.n.rows < 1500u);                           /* a few demodulated, not all */
    s_port.closed = false;
    s_port.oldest_us = 0;
    const unsigned before = s_port.packets;
    run_ms(100);
    CHECK(s_port.packets > before + 500);
    CHECK(s_port.oldest_us < 2500.0);
}

/* A new size begins between two rows, at once, and the tracker keeps its lock and its place in the field. */
static void test_size_changes_while_a_picture_is_received(void)
{
    begin(100.0, VM_FAST, true, false);
    run_ms(100);
    CHECK(s_stream.trk.in_field);
    const uint32_t locks = s_stream.trk.n.locks;
    static const struct { unsigned size; bool four_bit; } order[] = {
        { VM_NORMAL, true }, { VM_SHARP, true }, { VM_SHARP, false }, { VM_FAST, false }, { VM_NORMAL, false }, { VM_FAST, true } };
    for (unsigned k = 0; k < sizeof(order) / sizeof(order[0]); ++k) {
        const vm_size_t *size = &vm_sizes[order[k].size];
        const uint8_t number = s_stream.number;
        run_ms(3.3);                                              /* in the middle of a field */
        vs_set_format(&s_stream, size, order[k].four_bit);
        CHECK(s_stream.number != number);
        memset(s_port.rows, 0, sizeof(s_port.rows));
        const unsigned before = s_port.packets;
        run_ms(one_picture_ms(size));
        CHECK(s_port.packets > before + size->height_ntsc);
        check_packet(&s_port, size, order[k].four_bit);
        for (unsigned row = 0; row < VS_ROWS_MAX; ++row) CHECK((s_port.rows[row] > 0) == (row < size->height_ntsc));
    }
    CHECK(s_stream.trk.n.locks == locks);
}

static unsigned apart(unsigned a, unsigned b) { return a > b ? a - b : b - a; }

/* A port with room for everything: a picture takes as many fields as its size says, and no row goes twice. */
static void test_fields_share_the_rows_of_a_picture(void)
{
    for (unsigned size = 0; size < VM_SIZES; ++size) {
        const unsigned spread = vm_sizes[size].spread, height = vm_sizes[size].height_ntsc;
        begin(100.0, size, true, false);
        run_ms(200);
        const uint32_t first_packet = s_stream.n.packets, first_picture = s_stream.n.pictures, first_field = s_stream.field;
        run_ms(500);
        const unsigned rows = s_stream.n.packets - first_packet, pictures = s_stream.n.pictures - first_picture;
        const unsigned fields = s_stream.field - first_field;
        CHECK(apart(fields, 30) <= 1);
        CHECK(apart(pictures * spread, fields) <= spread);
        CHECK(apart(rows * spread, fields * height) <= height);
    }
}

int main(void)
{
    vc_init();
    test_checksum();
    test_format_of_every_size();
    test_slow_port_starves_no_row();
    test_old_rows_are_dropped();
    test_size_changes_while_a_picture_is_received();
    test_fields_share_the_rows_of_a_picture();
    return check_result("packets of the USB video");
}

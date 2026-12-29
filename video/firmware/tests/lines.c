/* Whole lines of the signal as packets: what the coded phase keeps of a line, the format, and which rows come when. */
#include <string.h>
#include "check.h"
#include "made_video.h"
#include "rawline.h"

typedef struct {
    double room, rate, at_us;     /* bytes free now; bytes a microsecond */
    unsigned packets, bytes, paired, last_row, last_field, wrong_rows, wrong_values, values, wrong_samples;
    unsigned rows[2][VS_ROWS_MAX];
    double seen_us[2][VS_ROWS_MAX], longest_gap_us;
} port_t;

static rl_t s_stream;
static port_t s_port;

static unsigned u16(const uint8_t *p) { return p[0] | (unsigned)p[1] << 8; }
static int i16(const uint8_t *p) { return (int16_t)u16(p); }

/* Mean frequency under a square of the made picture, from the changes between the values: turns in a sample. */
static double square_level(const uint8_t *values, unsigned turn, double first_sample, int square)
{
    const double from = made_ntsc.active + square * MADE_SQUARE + 20.0, to = from + MADE_SQUARE - 40.0;
    int sum = 0, count = 0;
    for (unsigned k = 1; k < PC_VALUES; ++k) {
        const double at = first_sample + (k - 1) * PC_STRIDE;
        if (at < from || at + PC_STRIDE > to) continue;
        sum += (int)((values[k] - values[k - 1] + turn / 2u) & (turn - 1u)) - (int)(turn / 2u);
        ++count;
    }
    return sum / (double)turn / count / PC_STRIDE;
}

static void check_coded(const uint8_t *p, unsigned payload, uint32_t origin)
{
    const bool fine = p[2] & RL_FLAG_FINE;
    const unsigned step = fine ? 8u : 16u;                               /* of 256 */
    uint8_t values[PC_VALUES];
    CHECK(pc_decode(p + RL_HEADER, payload, fine, values));
    const double porch = i16(p + 14) / 65536.0 / 2.0, sync = i16(p + 12) / 65536.0 / 2.0;    /* turns in a sample */
    unsigned number = 0;
    for (int square = 0; square < 8; ++square)
        number = number << 1 | ((square_level(values, 256u / step, i16(p + 8), square) - porch) / (porch - sync) * 40.0 > 50.0);
    s_port.wrong_rows += number != ((u16(p + 4) + made_ntsc.first) & 255u);
    const uint8_t *phase = vc_phase_table();
    for (unsigned k = 0; k < PC_VALUES; ++k) {
        const uint8_t a = phase[made_ring[(origin + k * PC_STRIDE) & (MADE_RING - 1u)]];
        const uint8_t b = phase[made_ring[(origin + k * PC_STRIDE + PC_PAIR) & (MADE_RING - 1u)]];
        const int apart = (int8_t)(uint8_t)(b - a);
        const int off = (int8_t)(uint8_t)(values[k] * (int)step - a - (apart + 1) / 2);
        s_port.wrong_values += abs(off) > (int)step / 2 + 1;          /* half a step, and what the halves round */
        ++s_port.values;
    }
}

static void check_samples(const uint8_t *p, uint32_t origin)
{
    for (unsigned k = 0; k < RL_SAMPLES; ++k)
        s_port.wrong_samples += p[RL_HEADER + k] != made_ring[(origin + k) & (MADE_RING - 1u)];
}

static bool port_write(void *ctx, const uint8_t *p, size_t bytes)
{
    port_t *port = ctx;
    port->room += (made_now_us - port->at_us) * port->rate;
    if (port->room > 4096.0 - 256.0) port->room = 4096.0 - 256.0;
    port->at_us = made_now_us;
    if ((double)bytes > port->room) return false;
    port->room -= (double)bytes;
    const unsigned payload = u16(p + 6), row = u16(p + 4), half = p[2] & VS_FLAG_LOWER ? 1u : 0u;
    CHECK(p[0] == 0xC5 && p[1] == 0x57);
    CHECK(bytes == RL_HEADER + payload + VS_CRC);
    CHECK(u16(p + RL_HEADER + payload) == vs_crc16(p + 2, RL_HEADER - 2u + payload));
    CHECK(!(p[2] & VS_FLAG_PAL) && row < 240u);
    if (s_stream.packet_line == vc_lines_gone(&s_stream.trk)) {          /* made just now: its samples are in the ring */
        const uint32_t origin = s_stream.trk.at + (uint32_t)i16(p + 8);
        if (p[2] & RL_FLAG_CODED) check_coded(p, payload, origin); else check_samples(p, origin);
    }
    if (port->rows[half][row]++ && made_now_us - port->seen_us[half][row] > port->longest_gap_us)
        port->longest_gap_us = made_now_us - port->seen_us[half][row];
    port->seen_us[half][row] = made_now_us;
    /* The second of a pair counts for both. */
    if (port->packets && p[3] == port->last_field && row % 2u && row == port->last_row + 1u) port->paired += 2u;
    port->last_row = row;
    port->last_field = p[3];
    ++port->packets;
    port->bytes += (unsigned)bytes;
    return true;
}

static void run(double db, rl_kind_t kind, double ms)
{
    static vc_source_t src;
    src = made_start(&made_ntsc, db, MADE_GAIN, true);
    vc_config_t cfg;
    vc_default_config(&cfg);
    s_port = (port_t){ .rate = 1.0, .at_us = made_now_us };
    rl_init(&s_stream, &src, &cfg, (vs_sink_t){ port_write, &s_port }, kind);
    for (const double end = made_now_us + ms * 1000.0; made_now_us < end;) (void)rl_step(&s_stream);
}

static unsigned rows_without(void)
{
    unsigned missing = 0;
    for (unsigned half = 0; half < 2; ++half)
        for (unsigned row = 0; row < 240; ++row) missing += !s_port.rows[half][row];
    return missing;
}

static void test_code_of_any_input(void)
{
    static uint8_t samples[PC_SAMPLES], values[PC_VALUES], words[PC_BYTES_MAX];
    for (unsigned round = 0; round < 200; ++round) {
        const bool fine = round & 1u;
        for (unsigned k = 0; k < PC_SAMPLES; ++k) samples[k] = (uint8_t)rand();
        const size_t bytes = pc_encode(samples, vc_phase_table(), fine, words);
        CHECK(bytes <= PC_BYTES_MAX);
        CHECK(pc_decode(words, bytes, fine, values));
        CHECK(!pc_decode(words, bytes - 1u, fine, values));
        const size_t in_place = pc_encode(samples, vc_phase_table(), fine, samples);
        CHECK(in_place == bytes && !memcmp(samples, words, bytes));
    }
}

static void test_coded(double db, rl_kind_t kind)
{
    run(db, kind, 1000.0);
    printf("%s %2.0f dB: %u packets/s, %u bytes each, %.0f kB/s, %u of %u values off, %u wrong rows, %.0f %% in pairs, longest gap %.0f ms\n",
           kind == RL_CODED ? "16 steps" : "32 steps", db, s_port.packets, s_port.bytes / s_port.packets, s_port.bytes / 1000.0, s_port.wrong_values, s_port.values,
           s_port.wrong_rows, 100.0 * s_port.paired / s_port.packets, s_port.longest_gap_us / 1000.0);
    CHECK(rows_without() == 0);
    CHECK(s_port.values > 100u * PC_VALUES && s_port.wrong_values == 0);
    CHECK(s_port.wrong_rows * 1000u <= s_port.packets);
    CHECK(s_port.paired * 10u >= s_port.packets * 8u);
    /* Against the mean time in which both halves come once: the port decides how long that is. */
    CHECK(s_port.longest_gap_us < 3.2 * 480.0 * 1000000.0 / s_port.packets);
}

static void test_samples(void)
{
    run(20, RL_EVERY_SAMPLE, 1700.0);
    printf("samples: %u packets, %u rounds, %u of 480 rows missing, %u wrong samples\n", s_port.packets,
           s_stream.n.rounds, rows_without(), s_port.wrong_samples);
    CHECK(s_port.packets > 400);
    CHECK(rows_without() == 0);
    CHECK(s_port.wrong_samples == 0);
}

int main(void)
{
    vc_init();
    test_code_of_any_input();
    test_coded(24, RL_CODED);
    test_coded(14, RL_CODED);
    test_coded(24, RL_CODED_FINE);
    test_coded(14, RL_CODED_FINE);
    test_samples();
    return check_result("lines of the signal");
}

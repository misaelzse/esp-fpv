/* vidmode: picture sizes of the USB video. See vidmode.h. */
#include "vidmode.h"
#include "vidrow.h"

#define NEARLY_ALL 85u           /* per cent of the rows of a size: some are always lost */
#define TOO_FEW 65u              /* per cent: no reason to look at another second */
#define GOOD_SECONDS 3u
#define SLOW_SECONDS 2u          /* one second with missing rows may be a fade of the signal */
#define PENALTY_FIRST 10u        /* seconds; doubled after each step up that failed */
#define PENALTY_LAST 40u
#define PACKET_EXTRA 12u         /* header and checksum of a row */
#define COLOR_BYTES 52u          /* a color packet */
#define COLOR_EVERY 4u           /* rows of a field from one with color to the next */

const vm_size_t vm_sizes[VM_SIZES] = {
    /* Every line of a field becomes a row. Leaving lines out breaks the thin strokes of the text in the picture. */
    [VM_FAST]   = { "fast",   160, 240, 288, 1, 1, 2, 5 },      /* 30 pictures/s, 756 kB/s with color */
    [VM_NORMAL] = { "normal", 240, 240, 288, 1, 1, 3, 6 },      /* 20 pictures/s, 696 kB/s with color */
    [VM_SHARP]  = { "sharp",  320, 240, 288, 1, 1, 3, 6 },      /* 20 pictures/s, 888 kB/s with color */
};

int vm_row(const vm_size_t *size, unsigned line)
{
    const unsigned part = line % size->of;
    return part < size->take ? (int)(line / size->of * size->take + part) : -1;
}

unsigned vm_height(const vm_size_t *size, bool pal) { return pal ? size->height_pal : size->height_ntsc; }

bool vm_row_has_color(const vm_size_t *size, unsigned row)
{
    /* Two fields: rows 0, 8, 16 of one and 5, 13, 21 of the other. With one or three, every fourth row of the picture is
     * already every fourth of its field. */
    if (size->spread == 2u) return (row + (row & 1u) * 3u) % (2u * COLOR_EVERY) == 0;
    return row % COLOR_EVERY == 0;
}

/* What a size sends in a second when no row is missing. */
static unsigned full_rows(const vm_size_t *size, bool pal) { return vm_height(size, pal) * (pal ? 50u : 60u) / size->spread; }

static unsigned full_bytes(const vm_size_t *size, bool pal, bool four_bit)
{
    const unsigned color = !pal && four_bit ? COLOR_BYTES : 0;
    return full_rows(size, pal) * (COLOR_EVERY * ((unsigned)vr_row_bytes(size->width, four_bit) + PACKET_EXTRA) + color) / COLOR_EVERY;
}

void vm_auto_init(vm_auto_t *a) { *a = (vm_auto_t){ .size = VM_FAST, .penalty = PENALTY_FIRST }; }

static unsigned step_down(vm_auto_t *a)
{
    a->wait = a->penalty;
    if (a->trying) a->penalty = a->penalty * 2u > PENALTY_LAST ? PENALTY_LAST : a->penalty * 2u;
    a->trying = false;
    a->good = a->slow = 0;
    return --a->size;
}

unsigned vm_auto_second(vm_auto_t *a, unsigned rows, unsigned bytes, bool pal, bool four_bit)
{
    const vm_size_t *now = &vm_sizes[a->size];
    const unsigned full = full_rows(now, pal);
    if (a->wait) --a->wait;
    a->slow = rows * 100u < full * NEARLY_ALL ? a->slow + 1u : 0;
    if (a->size > VM_FAST && (rows * 100u < full * TOO_FEW || a->slow >= SLOW_SECONDS)) return step_down(a);
    if (a->trying && !a->slow && ++a->good >= GOOD_SECONDS) {
        a->trying = false;
        a->good = 0;
        a->penalty = PENALTY_FIRST;
    }
    if (a->trying || a->size + 1u >= VM_SIZES) return a->size;
    /* The next size at the same bytes a second: right for the port, careful for the processor. */
    const bool room = bytes >= full_bytes(now + 1, pal, four_bit) / 100u * NEARLY_ALL;
    a->good = room ? a->good + 1u : 0;
    if (a->good < GOOD_SECONDS || a->wait) return a->size;
    a->good = 0;
    a->trying = true;
    return ++a->size;
}

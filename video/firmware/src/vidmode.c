/* vidmode: picture sizes of the USB video. See vidmode.h. */
#include "vidmode.h"
#include "vidrow.h"

#define NEARLY 95u               /* per cent: some rows are always lost, and a second holds no whole number of fields */
#define TOO_SLOW 20u             /* pictures a second: no reason to look at another second */
#define GOOD_SECONDS 3u
#define SLOW_SECONDS 2u          /* one second below VM_FLUENT may be a fade of the signal */
#define PENALTY_FIRST 10u        /* seconds; doubled after each step up that failed */
#define PENALTY_LAST 40u
#define PACKET_EXTRA 12u         /* header and checksum of a row */

const vm_size_t vm_sizes[VM_SIZES] = {
    /* Every line of a field becomes a row. Leaving lines out breaks the thin strokes of the text in the picture. */
    [VM_FAST]   = { "fast",   160, 240, 288, 1, 1, 2, 5 },      /* 30 pictures/s, 756 kB/s with color */
    [VM_NORMAL] = { "normal", 240, 240, 288, 1, 1, 3, 6 },      /* 20 pictures/s, 634 kB/s */
    [VM_SHARP]  = { "sharp",  320, 240, 288, 1, 1, 3, 6 },      /* 20 pictures/s, 826 kB/s */
};

int vm_row(const vm_size_t *size, unsigned line)
{
    const unsigned part = line % size->of;
    return part < size->take ? (int)(line / size->of * size->take + part) : -1;
}

unsigned vm_height(const vm_size_t *size, bool pal) { return pal ? size->height_pal : size->height_ntsc; }

static unsigned picture_bytes(const vm_size_t *size, bool pal, bool four_bit)
{
    return vm_height(size, pal) * ((unsigned)vr_row_bytes(size->width, four_bit) + PACKET_EXTRA);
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
    const unsigned height = vm_height(now, pal);
    if (a->wait) --a->wait;
    a->slow = rows * 100u < VM_FLUENT * height * NEARLY ? a->slow + 1u : 0;
    if (a->size > VM_FAST && (rows < TOO_SLOW * height || a->slow >= SLOW_SECONDS)) return step_down(a);
    if (a->trying && !a->slow && ++a->good >= GOOD_SECONDS) {
        a->trying = false;
        a->good = 0;
        a->penalty = PENALTY_FIRST;
    }
    if (a->trying || a->size + 1u >= VM_SIZES) return a->size;
    /* The next size at the same bytes a second: right for the port, careful for the processor. */
    const bool room = bytes >= VM_FLUENT * picture_bytes(now + 1, pal, four_bit);
    a->good = room ? a->good + 1u : 0;
    if (a->good < GOOD_SECONDS || a->wait) return a->size;
    a->good = 0;
    a->trying = true;
    return ++a->size;
}

/* vidmode: picture sizes of the USB video. See vidmode.h. */
#include "vidmode.h"
#include "vidrow.h"

#define FLUENT 25u               /* pictures a second */
#define SLOW 20u
#define GOOD_SECONDS 3u
#define PENALTY_FIRST 10u        /* seconds; doubled after each step up that failed */
#define PENALTY_LAST 40u
#define PACKET_EXTRA 12u         /* header and checksum of a row */

const vm_size_t vm_sizes[VM_SIZES] = {
    [VM_FAST]   = { "fast",   160, 120, 144, 1, 2, 2 },
    [VM_NORMAL] = { "normal", 240, 180, 216, 3, 4, 4 },
    [VM_SHARP]  = { "sharp",  320, 240, 288, 1, 1, 4 },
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

unsigned vm_auto_second(vm_auto_t *a, unsigned rows, bool pal, bool four_bit)
{
    const vm_size_t *now = &vm_sizes[a->size];
    if (a->wait) --a->wait;
    if (a->size > VM_FAST && rows < SLOW * vm_height(now, pal)) {
        if (a->trying) {
            a->wait = a->penalty;
            a->penalty = a->penalty * 2u > PENALTY_LAST ? PENALTY_LAST : a->penalty * 2u;
        }
        a->trying = false;
        a->good = 0;
        return --a->size;
    }
    if (a->trying && ++a->good >= GOOD_SECONDS) {
        a->trying = false;
        a->good = 0;
        a->penalty = PENALTY_FIRST;
    }
    if (a->trying || a->size + 1u >= VM_SIZES) return a->size;
    /* The next size at the same bytes a second: right for the port, careful for the processor. */
    const uint64_t bytes = (uint64_t)rows * picture_bytes(now, pal, four_bit) / vm_height(now, pal);
    const bool room = bytes >= FLUENT * picture_bytes(now + 1, pal, four_bit);
    a->good = room ? a->good + 1u : 0;
    if (a->good < GOOD_SECONDS || a->wait) return a->size;
    a->good = 0;
    a->trying = true;
    return ++a->size;
}

/* The picture sizes and the automatic choice of one. */
#include "check.h"
#include "vstream.h"

/* Every line that a size takes gives the next row, and the last one fills the picture. */
static void test_rows_of_the_sizes(void)
{
    for (unsigned size = 0; size < VM_SIZES; ++size)
        for (int pal = 0; pal < 2; ++pal) {
            unsigned next = 0;
            for (unsigned line = 0; line < (pal ? 288u : 240u); ++line) {
                const int row = vm_row(&vm_sizes[size], line);
                if (row >= 0) CHECK((unsigned)row == next++);
            }
            CHECK(next == vm_height(&vm_sizes[size], pal));
            CHECK(next <= VS_ROWS_MAX && vm_sizes[size].width <= VR_WIDTH_MAX);
        }
}

/* Seconds in which so many NTSC pictures arrive, also more than the transmitter sends. Every fourth row of the size fast has
 * a color packet. */
static unsigned seconds(vm_auto_t *a, unsigned count, unsigned pictures)
{
    for (unsigned k = 0; k < count; ++k) {
        const vm_size_t *size = &vm_sizes[a->size];
        const unsigned rows = pictures * size->height_ntsc;
        const unsigned row_bytes = VS_HEADER + size->width / 2u + VS_CRC + (a->size == VM_FAST ? VS_COLOR_PACKET / 4u : 0);
        (void)vm_auto_second(a, rows, rows * row_bytes, false, true);
    }
    return a->size;
}

static void test_goes_up_when_the_port_has_room(void)
{
    vm_auto_t a;
    vm_auto_init(&a);
    CHECK(seconds(&a, 60, 30) == VM_FAST);                /* all there is, with color: 756 kB/s */
    CHECK(seconds(&a, 2, 32) == VM_FAST);
    CHECK(seconds(&a, 1, 32) == VM_NORMAL);
    CHECK(seconds(&a, 60, 25) == VM_NORMAL);              /* fluent, but no room for sharp */
    CHECK(seconds(&a, 60, 32) == VM_NORMAL);
    CHECK(seconds(&a, 3, 34) == VM_SHARP);
    CHECK(seconds(&a, 60, 24) == VM_SHARP);               /* 25 but for some lost rows */
}

static void test_goes_down_when_pictures_are_missing(void)
{
    vm_auto_t a;
    vm_auto_init(&a);
    (void)seconds(&a, 3, 32);
    CHECK(seconds(&a, 5, 34) == VM_SHARP);
    CHECK(seconds(&a, 1, 23) == VM_SHARP);                /* one second below 25 may be a fade */
    CHECK(seconds(&a, 1, 23) == VM_NORMAL);
    CHECK(seconds(&a, 1, 12) == VM_FAST);                 /* below 20: at once */
}

static void test_waits_longer_after_every_failure(void)
{
    vm_auto_t a;
    vm_auto_init(&a);
    (void)seconds(&a, 3, 32);
    static const unsigned wait[] = {10, 20, 40, 40};
    for (unsigned k = 0; k < sizeof(wait) / sizeof(*wait); ++k) {
        CHECK(seconds(&a, 1, 12) == VM_FAST);
        CHECK(seconds(&a, wait[k] - 1u, 32) == VM_FAST);
        CHECK(seconds(&a, 1, 32) == VM_NORMAL);
    }
    (void)seconds(&a, 3, 25);                             /* a size that proves itself ends the penalty */
    CHECK(seconds(&a, 1, 12) == VM_FAST);
}

static void test_no_signal(void)
{
    vm_auto_t a;
    vm_auto_init(&a);
    (void)seconds(&a, 3, 32);
    CHECK(seconds(&a, 5, 34) == VM_SHARP);
    CHECK(seconds(&a, 2, 0) == VM_FAST);
}

int main(void)
{
    test_rows_of_the_sizes();
    test_goes_up_when_the_port_has_room();
    test_goes_down_when_pictures_are_missing();
    test_waits_longer_after_every_failure();
    test_no_signal();
    return check_result("picture sizes and the automatic one");
}

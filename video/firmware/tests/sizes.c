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

/* Every field has the same number of rows with color, and a row without color has one near. */
static void test_color_rows(void)
{
    for (unsigned k = 0; k < VM_SIZES; ++k) {
        const vm_size_t *size = &vm_sizes[k];
        unsigned of_field[4] = {0}, last = 0;
        for (unsigned row = 0; row < size->height_ntsc; ++row) {
            if (!vm_row_has_color(size, row)) continue;
            CHECK(row - last <= 5u);
            last = row;
            ++of_field[row % size->spread];
        }
        CHECK(size->height_ntsc - last <= 5u);
        for (unsigned field = 0; field < size->spread; ++field) CHECK(of_field[field] == size->height_ntsc / size->spread / 4u);
    }
}

/* Seconds of an NTSC signal in color, with a port that carries so many kB/s. */
static unsigned seconds(vm_auto_t *a, unsigned count, unsigned port)
{
    for (unsigned k = 0; k < count; ++k) {
        const vm_size_t *size = &vm_sizes[a->size];
        const unsigned row_bytes = VS_HEADER + size->width / 2u + VS_CRC + VS_COLOR_PACKET / 4u;
        const unsigned full = size->height_ntsc * 60u / size->spread, room = port * 1000u / row_bytes;
        const unsigned rows = room < full ? room : full;
        (void)vm_auto_second(a, rows, rows * row_bytes, false, true);
    }
    return a->size;
}

static void test_goes_up_when_the_port_has_room(void)
{
    vm_auto_t a;
    vm_auto_init(&a);
    CHECK(seconds(&a, 60, 580) == VM_FAST);               /* normal would miss more than 15 % of its rows */
    CHECK(seconds(&a, 2, 730) == VM_FAST);
    CHECK(seconds(&a, 1, 730) == VM_NORMAL);
    CHECK(seconds(&a, 60, 610) == VM_NORMAL);
    CHECK(seconds(&a, 60, 1200) == VM_NORMAL);            /* sharp is for people who choose it */
}

static void test_goes_down_when_rows_are_missing(void)
{
    vm_auto_t a;
    vm_auto_init(&a);
    CHECK(seconds(&a, 3, 730) == VM_NORMAL);
    CHECK(seconds(&a, 1, 550) == VM_NORMAL);              /* one second may be a fade */
    CHECK(seconds(&a, 1, 550) == VM_FAST);
    vm_auto_init(&a);
    CHECK(seconds(&a, 3, 730) == VM_NORMAL);
    CHECK(seconds(&a, 1, 400) == VM_FAST);                /* half of the rows: at once */
}

static void test_waits_longer_after_every_failure(void)
{
    vm_auto_t a;
    vm_auto_init(&a);
    (void)seconds(&a, 3, 730);
    static const unsigned wait[] = {10, 20, 40, 40};
    for (unsigned k = 0; k < sizeof(wait) / sizeof(*wait); ++k) {
        CHECK(seconds(&a, 1, 300) == VM_FAST);
        CHECK(seconds(&a, wait[k] - 1u, 730) == VM_FAST);
        CHECK(seconds(&a, 1, 730) == VM_NORMAL);
    }
    (void)seconds(&a, 3, 730);                            /* a size that proves itself ends the penalty */
    CHECK(seconds(&a, 1, 300) == VM_FAST);
    CHECK(seconds(&a, 10, 730) == VM_NORMAL);
}

static void test_no_signal(void)
{
    vm_auto_t a;
    vm_auto_init(&a);
    CHECK(seconds(&a, 3, 730) == VM_NORMAL);
    CHECK(seconds(&a, 1, 0) == VM_FAST);
}

int main(void)
{
    test_rows_of_the_sizes();
    test_color_rows();
    test_goes_up_when_the_port_has_room();
    test_goes_down_when_rows_are_missing();
    test_waits_longer_after_every_failure();
    test_no_signal();
    return check_result("picture sizes and the automatic one");
}

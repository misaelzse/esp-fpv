/* vidmode: the picture sizes of the USB video, and the automatic choice of one.
 *
 * Portable C: no ESP-IDF headers; the same file builds in the host tests. */
#pragma once
#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    const char *name;
    uint16_t width, height_ntsc, height_pal;
    uint8_t take, of;             /* the first `take` of every `of` lines of a field become rows */
    uint8_t spread;               /* fields that share the rows of a picture, so that the port works evenly */
    uint8_t fields;               /* most fields that one picture number lasts: with fewer, a slow port would never
                                     send a whole picture under one number */
} vm_size_t;

enum { VM_FAST, VM_NORMAL, VM_SHARP, VM_SIZES };
extern const vm_size_t vm_sizes[VM_SIZES];

/* Output row of a picture line (0 = first line of the picture), or -1. */
int vm_row(const vm_size_t *size, unsigned line);
unsigned vm_height(const vm_size_t *size, bool pal);

/* Whether a color packet follows the row: every fourth row of each field, and never more than five rows of the picture apart. */
bool vm_row_has_color(const vm_size_t *size, unsigned row);

/* Automatic size: the largest one whose rows nearly all find room in the port. A field brings its share of the rows of
 * every size, so all sizes move equally smoothly; a larger one takes more fields to renew the whole picture. */

typedef struct {
    unsigned size;                /* VM_FAST .. VM_SHARP */
    unsigned good, slow, wait;    /* seconds: with room for the next size; with missing rows; before the next attempt */
    unsigned penalty;             /* seconds to wait after the next step up that fails */
    bool trying;                  /* the last step went up and has not proved itself */
} vm_auto_t;

void vm_auto_init(vm_auto_t *a);

/* Call once a second with the rows and all bytes (color too) sent in that second. Returns the size to use from now on. */
unsigned vm_auto_second(vm_auto_t *a, unsigned rows, unsigned bytes, bool pal, bool four_bit);

#ifdef __cplusplus
}
#endif

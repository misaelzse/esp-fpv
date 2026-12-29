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
    uint8_t spread;               /* fields that share the rows of a picture: what the port carries at an even pace */
    uint8_t fields;               /* longest time that one picture number lasts: longer than a slow port needs for all rows,
                                     or no picture of it would ever be complete */
} vm_size_t;

enum { VM_FAST, VM_NORMAL, VM_SHARP, VM_SIZES };
extern const vm_size_t vm_sizes[VM_SIZES];

/* Output row of a picture line (0 = first line of the picture), or -1. */
int vm_row(const vm_size_t *size, unsigned line);
unsigned vm_height(const vm_size_t *size, bool pal);

/* Automatic size: the largest one that gives VM_FLUENT pictures a second. */
#define VM_FLUENT 25u

typedef struct {
    unsigned size;                /* VM_FAST .. VM_SHARP */
    unsigned good, slow, wait;    /* seconds: with room for the next size; below VM_FLUENT; before the next attempt */
    unsigned penalty;             /* seconds to wait after the next step up that fails */
    bool trying;                  /* the last step went up and has not proved itself */
} vm_auto_t;

void vm_auto_init(vm_auto_t *a);

/* Call once a second with the rows and all bytes (color too) sent in that second. Returns the size to use from now on. */
unsigned vm_auto_second(vm_auto_t *a, unsigned rows, unsigned bytes, bool pal, bool four_bit);

#ifdef __cplusplus
}
#endif

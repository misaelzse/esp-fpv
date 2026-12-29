// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "avi.h"

// The 4:3 receiver only needs 240 of the 320 luminance samples. During
// recording each FIFO allocation lends its 640 unused bytes to this ring.
enum { JPEG_PAGES=21, JPEG_SPARE=640, JPEG_INDEX=JPEG_SPARE-AVI_SECTOR,
       CLIP_FRAMES=JPEG_PAGES*JPEG_INDEX };
typedef struct {
    uint8_t *page[JPEG_PAGES];
    uint32_t bits;
    unsigned count,used,rows,clipped;
    int dc[3];
    bool failed;
} jpeg_t;
void jpeg_begin(jpeg_t *j);
// Eight rows of 240 luma samples and two rows of 40 packed Cb/Cr pairs.
void jpeg_strip(jpeg_t *j, const uint8_t *gray, const uint8_t *tint, unsigned color);
unsigned jpeg_end(jpeg_t *j);
static inline uint8_t *index_at(jpeg_t *j,unsigned idx)
{
    return &j->page[idx/JPEG_INDEX][AVI_SECTOR+idx%JPEG_INDEX];
}

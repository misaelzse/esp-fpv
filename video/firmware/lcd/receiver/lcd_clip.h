// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "frame_jpeg.h"

typedef struct {uint32_t number,frames,bytes,started,elapsed,skipped,clipped;bool open;} clip_status_t;
// All file operations are serialized by the paint task. Never open an
// existing video for writing. File numbers identify clips without an RTC.
void clip_page(unsigned n,uint8_t *page);
typedef void (*clip_preview_t)(const jpeg_t *jpeg,unsigned length);
void clip_preview(clip_preview_t send,bool recording);
bool clip_start(uint32_t now,bool test);
bool clip_finish(uint32_t now);
bool clip_feed(uint32_t frame,unsigned y,const uint8_t *gray,const uint8_t *tint,
               unsigned color,uint32_t now);
clip_status_t clip_status(void);

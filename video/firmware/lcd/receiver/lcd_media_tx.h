// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "lcd_media.h"
#include "frame_jpeg.h"

bool media_status(const char *line,unsigned length);
bool media_send(const char *line,unsigned length);
bool media_item(media_item_t item);
void media_preview(const jpeg_t *jpg,unsigned length);
unsigned media_frame_count(void);
unsigned media_drop_count(void);

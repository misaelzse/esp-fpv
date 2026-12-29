// SPDX-License-Identifier: GPL-3.0-only
// In-memory FatFs subset used only by the host tests.
#pragma once
#include <stdint.h>
typedef unsigned UINT, FRESULT, FSIZE_t;
enum { FR_OK,FR_EXIST,FR_MISSING,FR_IO,FA_READ=1,FA_WRITE=2,FA_CREATE_NEW=4 };
typedef struct { char name[26];uint8_t *data;unsigned size,space; } file_t;
typedef struct {file_t *slot; unsigned cursor,mode;} FIL;
#define f_size(f) ((f)->slot->size)
#define f_tell(f) ((f)->cursor)
FRESULT f_open(FIL *,const char *,unsigned);
FRESULT f_close(FIL *);
FRESULT f_write(FIL *,const void *,unsigned,UINT *);
FRESULT f_read(FIL *,void *,unsigned,UINT *);
FRESULT f_lseek(FIL *,unsigned);
FRESULT f_sync(FIL *);

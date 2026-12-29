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
enum { AM_HID=2, AM_SYS=4, AM_DIR=16 };
typedef struct {unsigned cursor;} FF_DIR;
typedef struct {unsigned fsize,fattrib;char fname[40];} FILINFO;
FRESULT f_stat(const char *,FILINFO *);
FRESULT f_opendir(FF_DIR *,const char *);
FRESULT f_readdir(FF_DIR *,FILINFO *);
FRESULT f_closedir(FF_DIR *);

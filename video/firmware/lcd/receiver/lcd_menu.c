// SPDX-License-Identifier: GPL-3.0-only
// The analog menu owns a full TV raster and DMA chain. The LCD needs only
// its startup flag so calibration can run during the original splash period.
#include "receiver.h"
volatile int s_menu_cursor;
volatile int s_exp_sub=-1;
volatile int s_cal_sub=-1;
bool s_exp_failed;
static volatile bool start, status;
bool menu_open(void){return false;}
void menu_close(void){}
void menu_render(void){}
bool menu_splash_begin(void){start=true;return true;}
void menu_splash_end(void){start=false;}
void menu_splash_progress(int percent){(void)percent;}
bool menu_splash_active(void){return start;}
void menu_set_standard_mode(std_mode_t mode){s_std_mode=mode;}
void menu_dac_step(void){}
void status_screen(const char *title,const char *a,const char *b,int p)
{
    (void)title;(void)a;(void)b;(void)p;
    status=true;
}
void status_screen_end(void){status=false;}
bool menu_status_active(void){return status;}

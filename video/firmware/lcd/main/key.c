// SPDX-License-Identifier: GPL-3.0-only
#include "key.h"

action_t key_read(lcd_key_t *k,bool pressed,uint32_t now)
{
    if(pressed!=k->raw) {k->raw=pressed;k->changed=now;}
    if(now-k->changed<28) return KEY_IDLE;
    // A BOOT press held through reset must never count as an action.
    if(!k->armed) {if(!pressed) k->armed=true;return KEY_IDLE;}
    if(k->down!=pressed){
        k->down=pressed;
        if(!pressed) return k->long_sent?KEY_IDLE:KEY_TAP;
        k->pressed=now;k->long_sent=false;
    }
    if(k->down && !k->long_sent && now-k->pressed>=700){
        k->long_sent=true;
        return KEY_HOLD;
    }
    return KEY_IDLE;
}

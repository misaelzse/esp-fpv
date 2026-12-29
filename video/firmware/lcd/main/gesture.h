// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "key.h"

typedef enum { PRESS_NONE, PRESS_SINGLE, PRESS_DOUBLE, PRESS_LONG, PRESS_CONFIRM } press_t;
typedef struct {lcd_key_t key;uint32_t tapped;bool pending,confirmed;} gesture_t;

// Confirmation requires a new press after the menu gesture has been released.
static inline press_t gesture_read(gesture_t *g,bool down,uint32_t now,bool confirm)
{
    action_t action=key_read(&g->key,down,now);
    if(!g->key.down)g->confirmed=false;
    if(action==KEY_HOLD){
        g->pending=false;
        if(!confirm)return PRESS_LONG;
    }
    if(confirm&&down&&g->key.down&&g->key.long_sent&&!g->confirmed&&now-g->key.pressed>=3000){
        g->confirmed=true;return PRESS_CONFIRM;
    }
    if(action==KEY_TAP){
        if(g->pending&&now-g->tapped<350){
            g->pending=false;return PRESS_DOUBLE;
        }
        g->pending=true;g->tapped=now;
    }
    if(g->pending&&!g->key.down&&now-g->tapped>=350){
        g->pending=false;return PRESS_SINGLE;
    }
    return PRESS_NONE;
}

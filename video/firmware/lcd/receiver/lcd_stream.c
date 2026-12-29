// SPDX-License-Identifier: GPL-3.0-only
#include "receiver.h"
#include "panel.h"
#include "drawing.h"
#include "lcd_rows.h"
#include "lcd_stream.h"
#include "ring_source.h"
#include "esp_heap_caps.h"
#include "esp_timer.h"
#include <string.h>

// No full framebuffer on this 4 MB board. The producer never waits for SPI.
enum { BATCH=8, BUFFERS=21, WAKE_US=100, REST_US=400, FLAGS=15 };
typedef struct {
    uint32_t view, frame;
    uint16_t x,y,w,h;
    uint16_t valid, colored;
    _Alignas(4) uint8_t gray[BATCH][VIEW_WIDTH], tint[BATCH/4][COLOR_GROUPS];
} strip_t;
_Static_assert((int)BATCH<=LCD_ROWS && (int)VIEW_WIDTH==LCD_WIDTH && (int)VIEW_HEIGHT==LCD_HEIGHT,"panel geometry");
static QueueHandle_t pending,spare;
static TaskHandle_t decoder;
static esp_timer_handle_t alarm;
static int64_t rested;
static volatile uint32_t view;
static volatile lcd_counts_t stats;
static uint16_t *tile[2];
static lcd_layout_t output;

void stream_set(unsigned mode)
{
    if((view&FLAGS)==mode)return;
    if(mode&STREAM_ON)layout_make(&output,240,mode&STREAM_WIDE,0);
    view=((view&~FLAGS)+FLAGS+1)|mode;
}

bool stream_live(void){return view&STREAM_ON;}
lcd_counts_t stream_counts(void){return stats;}

static void wake(void *data)
{
    (void)data;
    xTaskNotifyGive(decoder);
}

static bool pause_dma(vc_source_t *src,unsigned us)
{
    if(esp_timer_start_once(alarm,us)==ESP_OK)
        (void)ulTaskNotifyTake(pdTRUE,pdMS_TO_TICKS(2));
    rested=esp_timer_get_time();
    return ring_source_rested(src);
}

static bool wait_dma(void *p){return stream_live() && pause_dma(p,WAKE_US);}

static void rest(vc_tracker_t *t,vc_source_t *src,int line,uint32_t *slept,bool capture)
{
    const UBaseType_t priority=t->locked?(capture?4:2):1;
    if(uxTaskPriorityGet(NULL)!=priority)vTaskPrioritySet(NULL,priority);
    int64_t elapsed=esp_timer_get_time()-rested;
    if(line<0&&line!=VC_NO_ROW){
        vTaskDelay(line==VC_ERR_STALLED?pdMS_TO_TICKS(5):1);
    }else if(elapsed>500&&vc_may_sleep(t,slept)){
        vTaskDelay(1);
    }else{
        if(elapsed>3000)(void)pause_dma(src,REST_US);
        return;
    }
    rested=esp_timer_get_time();
    (void)ring_source_rested(src);
}

static void release(strip_t *s)
{
    // Each buffer belongs to exactly one queue or task at a time.
    BaseType_t ok=xQueueSend(spare,&s,0);
    configASSERT(ok==pdTRUE);
    (void)ok;
}

static void flush(strip_t **slot)
{
    strip_t *s=*slot;
    if(!s)return;
    if(!s->valid||xQueueSend(pending,&s,0)!=pdTRUE){
        if(s->valid)stats.full+=s->h;
        release(s);
    }
    *slot=NULL;
}

// The gray samples fit in the FIFO. Expand only when the SPI engine needs
// more pixels. The other tile stays owned by DMA until the next completion.
void stream_paint(void)
{
    static uint32_t frame;
    static unsigned next,which;
    strip_t *s;
    if(xQueueReceive(pending,&s,pdMS_TO_TICKS(4))!=pdTRUE)return;
    if(s->view==view){
        if(s->frame!=frame){frame=s->frame;next=0;}
        const lcd_layout_t *p=&output;
        uint16_t *buf=tile[which];
        for(unsigned i=0;i<s->h;i++){
            uint16_t *dst=buf+i*s->w;
            int row=nearest_line(s->valid,i,s->h);
            if(row<0){stats.faults++;release(s);return;}
            if(row!=(int)i)stats.repaired++;
            const uint8_t *tint=s->colored&(1<<(row/4))?s->tint[row/4]:NULL;
            video_row(dst,p,s->gray[row],tint);
            if((s->view&STREAM_TEST)&&s->y+i>=10&&s->y+i<24){
                memset(dst+10,0,80*sizeof(*dst));
                text_row(dst,p->pixels,s->y+i,14,10,2,"PRUEBA",lcd_rgb(255,255,255));
            }
        }
        esp_err_t err=lcd_stream_push(s->x,s->y,s->w,s->h,buf);
        if(err==ESP_OK){
            which^=1;
            if(s->y+s->h==LCD_HEIGHT)err=lcd_finish();
        }
        if(err!=ESP_OK){
            stats.faults++;
            while(lcd_finish()!=ESP_OK)vTaskDelay(pdMS_TO_TICKS(50));
        }else{
            stats.rows+=s->h;
            if(s->y==next){
                next+=s->h;
                if(next==LCD_HEIGHT)stats.frames++;
            }
        }
    }
    release(s);
}

static vc_tracker_t tracker;
static lcd_layout_t layout[2];


static void produce(uint32_t mode)
{
    static uint32_t frame;
    const bool test=mode&STREAM_TEST, wide=mode&STREAM_WIDE;
    const uint32_t epoch=s_control_epoch;
    vc_source_t src={.idle=wait_dma};
    ring_source_init(&src);
    vc_config_t cfg;
    vc_default_config(&cfg);
    vc_tracker_t *t=&tracker;
    vc_tracker_init(t,&src,&cfg);
    if(test)vc_free_run(t);
    strip_t *batch=NULL;
    lcd_layout_t *p=NULL;
    uint32_t field=UINT32_MAX,slept=UINT32_MAX;
    unsigned rows=0;
    uint32_t previous=0;
    bool started=false;
    rested=esp_timer_get_time();
    while(mode==view && epoch==s_control_epoch){
        const int line=vc_next_line(t);
        if(line>=0){
            if(field!=t->field){
                flush(&batch);
                if(p)stats.missed+=VIEW_HEIGHT-rows;
                field=t->field;
                rows=0;
                p=NULL;
                unsigned backlog=BUFFERS-uxQueueMessagesWaiting(spare);
                if(field_due(field,previous,started,wide,backlog)){
                    started=true;
                    previous=field;
                    unsigned height=vc_height(t);
                    lcd_layout_t *candidate=&layout[frame&1];
                    if(candidate->height!=height||candidate->source!=(wide?320:240)){
                        if(!layout_make(candidate,height,wide,frame))break;
                    }
                    p=candidate;
                    frame++;
                    stats.attempts++;
                }else if(started&&field-previous>=2u)stats.deferred++;
            }
            int y=p&&line<p->height?p->row[line]:-1;
            if(y>=0){
                if(batch&&y>=batch->y+batch->h)flush(&batch);
                if(!batch&&xQueueReceive(spare,&batch,0)==pdTRUE){
                    batch->x=p->x;batch->w=p->width;batch->y=(y/BATCH)*BATCH;
                    batch->h=VIEW_HEIGHT-batch->y<BATCH?VIEW_HEIGHT-batch->y:BATCH;
                    batch->view=mode;batch->frame=frame;
                    batch->valid=batch->colored=0;
                }
                if(!batch){
                    stats.full++;
                }else{
                    unsigned i=y-batch->y;
                    uint8_t *gray=batch->gray[i],*color=batch->tint[i/4];
                    if(!vc_row_fits(t,t->at)||vc_demod_row(t,t->at,p->source,false,gray)!=0){
                        stats.stale++;
                    }else{
                        unsigned cell=1<<(i/4);
                        if(!(mode&STREAM_GRAY)&&!(batch->valid&(15u<<((i/4)*4)))){
                            if(vc_color_line(t,t->at,color)){
                                batch->colored|=cell;
                                stats.color++;
                            }
                        }
                        if(test){
                            demo_row(gray,color,p->source,y,frame);
                            if(!(mode&STREAM_GRAY))batch->colored|=cell;
                        }
                        batch->valid|=1<<i;
                        rows++;
                    }
                    if(i+1==batch->h)flush(&batch);
                }
            }
        }
        if(line==VC_ERR_OVERRUN)stats.overruns++;
        rest(t,&src,line,&slept,!wide||p!=NULL);
    }
    if(batch)release(batch);
    vTaskPrioritySet(NULL,1);
}

static void decode_task(void *data)
{
    (void)data;
    for(;;){
        uint32_t mode=view;
        if(mode&STREAM_ON)produce(mode);
        else vTaskDelay(pdMS_TO_TICKS(4));
    }
}

void stream_init(uint16_t *a,uint16_t *b)
{
    tile[0]=a;tile[1]=b;
    vc_init();
    color_setup();
    spare=xQueueCreate(BUFFERS,sizeof(strip_t*));
    pending=xQueueCreate(BUFFERS,sizeof(strip_t*));
    ESP_ERROR_CHECK(spare&&pending?ESP_OK:ESP_ERR_NO_MEM);
    for(unsigned i=0;i<BUFFERS;i++){
        strip_t *s=heap_caps_malloc(sizeof(*s),MALLOC_CAP_8BIT|MALLOC_CAP_INTERNAL);
        ESP_ERROR_CHECK(s?ESP_OK:ESP_ERR_NO_MEM);
        release(s);
    }
    const esp_timer_create_args_t timer={.callback=wake,.name="lcd_wake"};
    ESP_ERROR_CHECK(esp_timer_create(&timer,&alarm));
    ESP_ERROR_CHECK(xTaskCreate(decode_task,"lcd_iq",5120,NULL,1,&decoder)==pdPASS?ESP_OK:ESP_ERR_NO_MEM);
}

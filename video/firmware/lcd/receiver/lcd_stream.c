// SPDX-License-Identifier: GPL-3.0-only
#include "receiver.h"
#include "panel.h"
#include "drawing.h"
#include "lcd_rows.h"
#include "lcd_repair.h"
#include "lcd_clip.h"
#include "lcd_stream.h"
#include "ring_source.h"
#include "esp_heap_caps.h"
#include "esp_timer.h"
#include <string.h>

// No full framebuffer on this 4 MB board. The producer never waits for SPI.
enum { BATCH=8, BUFFERS=21, WAKE_US=100, REST_US=400, FLAGS=255 };
typedef struct {
    uint32_t view, frame;
    uint16_t x,y,w,h;
    uint16_t valid, colored;
    _Alignas(4) uint8_t gray[BATCH*VIEW_WIDTH], tint[BATCH/4][COLOR_GROUPS];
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

static volatile bool decoding;
static volatile int strength=-1;
static bool io_error;
static uint8_t edge[VIEW_WIDTH];
static unsigned which,next;
static uint32_t frame,version;
static int last_meter=-2;
static char manual_label[]="B1  MANUAL";
void stream_channel(unsigned n)
{
    if(n>=48)return;
    manual_label[0]="RABEFL"[n/8];
    manual_label[1]='1'+n%8;
}

void stream_signal(int level){strength=level;}
bool stream_write_error(void){return io_error;}

// If the 4:3 FIFO lends memory to the recorder, there must not be an
// in-flight 320-sample line using the same bytes, even on a fast mode switch.
void stream_quiet(void)
{
    stream_set(0);
    while(decoding)vTaskDelay(1);
    strip_t *s;
    while(xQueueReceive(pending,&s,0)==pdTRUE)release(s);
    ESP_ERROR_CHECK(lcd_finish());
    io_error=false;
    last_meter=-2;
    next=0;
}

static uint32_t stamp(void){return (uint32_t)(esp_timer_get_time()/1000);}

static void sidebar(const lcd_layout_t *p)
{
    if(!(view&STREAM_METER)||(view&(STREAM_WIDE|STREAM_MUTE)))return;
    int level=(view&STREAM_TEST)?-1:strength;
    int n=level<0?-1:(level+9)/10;
    if(last_meter==n)return;
    uint16_t *buf=tile[which];
    for(int y=0;y<METER_H;y++)meter_row(buf+y*METER_W,y,level);
    int x=p->x+p->width+(p->x-METER_W)/2;
    if(lcd_push(x,(LCD_HEIGHT-METER_H)/2,METER_W,METER_H,buf)==ESP_OK&&lcd_finish()==ESP_OK)
        last_meter=n;
    else stats.faults++;
}

// Drawing goes to the RGB tile only. Video files never include these labels.
static void overlay(uint16_t *dst,unsigned width,unsigned y,uint32_t mode,unsigned elapsed)
{
    if((mode&(STREAM_METER|STREAM_WIDE))==(STREAM_METER|STREAM_WIDE))
        meter_row(dst+width-METER_W-4,(int)y-(LCD_HEIGHT-METER_H)/2,mode&STREAM_TEST?-1:strength);
    if((mode&STREAM_MANUAL)&&y>=7&&y<31){
        memset(dst+12,0,134*sizeof(*dst));
        text_row(dst,width,y,19,12,2,manual_label,lcd_rgb(255,196,42));
    }
    if((mode&STREAM_TEST)&&y>=10&&y<24){
        int x=mode&STREAM_RECORD?width-89:10;
        memset(dst+x,0,78*sizeof(*dst));
        text_row(dst,width,y,x+3,10,2,"PRUEBA",lcd_rgb(255,255,255));
    }
    if((mode&STREAM_RECORD)&&y>=5&&y<29){
        memset(dst+5,0,126*sizeof(*dst));
        if(y>=12&&y<22)for(unsigned k=10;k<20;k++)dst[k]=lcd_rgb(255,45,14);
        char label[]="REC 00:00";
        label[4]+=(elapsed/600)%10;
        label[5]+=(elapsed/60)%10;
        label[7]+=(elapsed/10)%6;
        label[8]+=elapsed%10;
        text_row(dst,width,y,23,10,2,label,lcd_rgb(255,255,255));
    }
}

static void submit(unsigned y,unsigned h,unsigned elapsed)
{
    const lcd_layout_t *p=&output;
    uint16_t *buf=tile[which];
    for(unsigned i=0;i<h;i++)overlay(buf+i*p->width,p->pixels,y+i,version,elapsed);
    esp_err_t err=ESP_OK;
    if(!(version&STREAM_MUTE))err=lcd_stream_push(p->x,y,p->width,h,buf);
    if(err==ESP_OK){
        which^=1;
        if(y+h==LCD_HEIGHT)err=lcd_finish();
    }
    if(err!=ESP_OK){
        stats.faults++;
        while(lcd_finish()!=ESP_OK)vTaskDelay(pdMS_TO_TICKS(50));
    }else{
        stats.rows+=h;
        if(y==next){
            next+=h;
            if(next==LCD_HEIGHT)stats.frames++;
        }
        if(y+h==LCD_HEIGHT)sidebar(p);
    }
}

// Fill short holes that span an entire strip with an edge of this same
// field. Long gaps remain visible in the drop counters and skip the frame.
static void gap(unsigned end,const uint8_t *fallback,const uint8_t *chroma,unsigned elapsed)
{
    const lcd_layout_t *p=&output;
    if(next>=end||end-next>16||!fallback)return;
    while(next<end){
        unsigned h=end-next>BATCH?BATCH:end-next;
        unsigned y=next;
        uint16_t *dst=tile[which];
        video_row(dst,p,fallback,chroma);
        for(unsigned k=1;k<h;k++)memcpy(dst+k*p->width,dst,p->width*2);
        submit(y,h,elapsed);
        if(next==y)break;
        if((version&STREAM_RECORD)&&h==BATCH){
            // The other tile is now free and has room for eight luma lines.
            uint8_t *tmp=(uint8_t*)tile[which];
            for(unsigned i=0;i<BATCH;i++)memcpy(tmp+i*240,fallback,240);
            if(!clip_feed(frame,y,tmp,NULL,0,stamp()))io_error=true;
        }
        stats.repaired+=h;
    }
}

void stream_paint(void)
{
    strip_t *s;
    if(xQueueReceive(pending,&s,pdMS_TO_TICKS(4))!=pdTRUE)return;
    if(s->view==view&&s->valid){
        const lcd_layout_t *p=&output;
        unsigned elapsed=(view&STREAM_RECORD)?(stamp()-clip_status().started)/1000:0;
        if(version!=view||s->frame!=frame){
            if(version==view&&next&&next<LCD_HEIGHT)gap(LCD_HEIGHT,edge,NULL,elapsed);
            version=view;frame=s->frame;next=0;
        }
        if(s->y>next){
            unsigned first=__builtin_ctz((unsigned)s->valid);
            const uint8_t *c=s->colored&(1<<(first/4))?s->tint[first/4]:NULL;
            gap(s->y,s->gray+first*p->source,c,elapsed);
        }
        if(s->valid!=((1u<<s->h)-1))
            stats.repaired+=fill_rows(s->gray,p->source,s->h,s->valid,next&&next==s->y?edge:NULL);
        memcpy(edge,s->gray+(s->h-1)*p->source,p->source);
        uint16_t *buf=tile[which];
        for(unsigned i=0;i<s->h;i++){
            const uint8_t *tint=s->colored&(1<<(i/4))?s->tint[i/4]:NULL;
            video_row(buf+i*s->w,p,s->gray+i*p->source,tint);
        }
        submit(s->y,s->h,elapsed);
        if((version&STREAM_RECORD)&&s->h==BATCH&&
           !clip_feed(frame,s->y,s->gray,&s->tint[0][0],s->colored,stamp()))io_error=true;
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
                bool due=field_due(field,previous,started,wide,backlog);
                if(mode&STREAM_RECORD)due=due&&!backlog;
                unsigned height=vc_height(t);
                if(due&&field_start_ok((unsigned)line,height,wide)){
                    started=true;
                    previous=field;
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
                    uint8_t *gray=batch->gray+i*p->source,*color=batch->tint[i/4];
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
        rest(t,&src,line,&slept,(!(mode&STREAM_RECORD)&&!wide)||p!=NULL);
    }
    if(batch)release(batch);
    vTaskPrioritySet(NULL,1);
}

static void decode_task(void *data)
{
    (void)data;
    for(;;){
        uint32_t mode=view;
        if(mode&STREAM_ON){
            decoding=true;
            if(mode==view)produce(mode);
            decoding=false;
        }
        else vTaskDelay(pdMS_TO_TICKS(4));
    }
}

void stream_init(uint16_t *a,uint16_t *b)
{
    tile[0]=a;tile[1]=b;
    _Static_assert(BATCH*(VIEW_WIDTH-240)==JPEG_SPARE && (int)BUFFERS==JPEG_PAGES,"recorder FIFO");
    vc_init();
    color_setup();
    spare=xQueueCreate(BUFFERS,sizeof(strip_t*));
    pending=xQueueCreate(BUFFERS,sizeof(strip_t*));
    ESP_ERROR_CHECK(spare&&pending?ESP_OK:ESP_ERR_NO_MEM);
    for(unsigned i=0;i<BUFFERS;i++){
        strip_t *s=heap_caps_malloc(sizeof(*s),MALLOC_CAP_8BIT|MALLOC_CAP_INTERNAL);
        ESP_ERROR_CHECK(s?ESP_OK:ESP_ERR_NO_MEM);
        clip_page(i,s->gray+BATCH*240);
        release(s);
    }
    const esp_timer_create_args_t timer={.callback=wake,.name="lcd_wake"};
    ESP_ERROR_CHECK(esp_timer_create(&timer,&alarm));
    ESP_ERROR_CHECK(xTaskCreate(decode_task,"lcd_iq",5120,NULL,1,&decoder)==pdPASS?ESP_OK:ESP_ERR_NO_MEM);
}

// SPDX-License-Identifier: GPL-3.0-only
#include "receiver.h"
#include "panel.h"
#include "drawing.h"
#include "lcd_rows.h"
#include "lcd_detail.h"
#include "lcd_repair.h"
#include "lcd_clip.h"
#include "lcd_stream.h"
#include "ring_source.h"
#include "esp_heap_caps.h"
#include "esp_timer.h"
#include <string.h>

// No full framebuffer on this 4 MB board. The producer never waits for SPI.
enum { BATCH=8, BUFFERS=21, WAKE_US=100, REST_US=400, FLAGS=511 };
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
    if(mode&STREAM_ON)layout_make(&output,240,mode&STREAM_WIDE);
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
static uint8_t edge[VIEW_WIDTH],edge_uv[COLOR_GROUPS];
static bool edge_has_uv,contiguous;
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
        // Resume local repairs after a long hole, while keeping the
        // damaged frame out of the completed-frame count.
        if(y!=next)contiguous=false;
        next=y+h;
        if(next==LCD_HEIGHT&&contiguous)stats.frames++;
        if(y+h==LCD_HEIGHT)sidebar(p);
    }
}

// Interpolate only within this field. A missing tail uses its last row
// and color. A missing head uses the new field, never the old screen.
static void gap(unsigned end,const uint8_t *after,const uint8_t *uv,unsigned ahead,unsigned elapsed)
{
    const lcd_layout_t *p=&output;
    if(next>=end||end-next>16||(!next&&!after))return;
    const unsigned start=next,span=end-start+ahead+1;
    const uint8_t *before=start?edge:NULL,*before_uv=start&&edge_has_uv?edge_uv:NULL;
    while(next<end){
        unsigned h=end-next>BATCH?BATCH:end-next;
        unsigned y=next;
        // Only on a whole missing strip. The opposite tile may still be
        // on its way to SPI. Drain it before borrowing its unused memory.
        if(lcd_finish()!=ESP_OK){stats.faults++;return;}
        uint16_t *dst=tile[which];
        uint8_t *tmp=(uint8_t*)tile[which^1],*tint=tmp+BATCH*VIEW_WIDTH;
        unsigned colored=0;
        for(unsigned i=0;i<h;i++){
            unsigned k=y-start+i+1,g=i/4;
            uint8_t *row=tmp+i*p->source,*color=tint+g*COLOR_GROUPS;
            mix_rows(row,p->source,before,after,k,span);
            if(!(i&3))colored|=mix_tint(color,COLOR_GROUPS,before_uv,uv,(k-1)/4+1,(end-start+ahead)/4+1)<<g;
            video_row(dst+i*p->width,p,row,colored&(1u<<g)?color:NULL);
        }
        submit(y,h,elapsed);
        if(next==y)break;
        if((version&(STREAM_RECORD|STREAM_USB))&&h==BATCH&&
           !clip_feed(frame,y,tmp,tint,colored,stamp()))io_error=true;
        if(next==end&&end<LCD_HEIGHT){
            memcpy(edge,tmp+(h-1)*p->source,p->source);
            edge_has_uv=colored&(1u<<((h-1)/4));
            if(edge_has_uv)memcpy(edge_uv,tint+((h-1)/4)*COLOR_GROUPS,COLOR_GROUPS);
        }
        stats.repaired+=h;
    }
}

static const uint8_t *uv_at(const strip_t *s,unsigned i)
{
    return s->colored&(1u<<(i/4))?s->tint[i/4]:NULL;
}

// The producer cannot modify a queued strip. Only a lost bottom row
// justifies waiting for the next strip, bounded even if the signal dies.
static void repair_strip(strip_t *s,const lcd_layout_t *p)
{
    const uint8_t *following=NULL,*after_uv=NULL;
    unsigned ahead=0;
    strip_t *look;
    if(s->y+s->h<LCD_HEIGHT&&!(s->valid&(1u<<(s->h-1)))&&
       xQueuePeek(pending,&look,pdMS_TO_TICKS(2))==pdTRUE&&
       look->view==s->view&&look->frame==s->frame&&look->valid&&
       look->y>=s->y+s->h&&look->y<=s->y+s->h+16){
        unsigned first=__builtin_ctz((unsigned)look->valid);
        following=look->gray+first*p->source;
        after_uv=uv_at(look,first);
        ahead=look->y-s->y-s->h+first;
    }
    bool prev=next&&next==s->y;
    stats.repaired+=fill_rows_between(s->gray,p->source,s->h,s->valid,
                                      prev?edge:NULL,following,ahead);
    // A missing four-row group has no local burst to recover. Fill its
    // chroma alongside its luma. Never color an intact group by inference.
    for(unsigned i=0;i<s->h;i+=4){
        if(s->valid&(15u<<i))continue;
        const uint8_t *a=i?uv_at(s,i-4):prev&&edge_has_uv?edge_uv:NULL;
        const uint8_t *b=i+4<s->h?uv_at(s,i+4):after_uv;
        s->colored|=mix_tint(s->tint[i/4],COLOR_GROUPS,a,b,1,2+(i+4<s->h?0:ahead/4))<<(i/4);
    }
}

// Read adjacent colors only if already available in this field. Never
// wait for a future strip or use the next field to color the bottom row.
static void panel_colors(const strip_t *s,uint8_t out[2][COLOR_GROUPS])
{
    const uint8_t *above=next&&next==s->y&&edge_has_uv?edge_uv:NULL,*below=NULL;
    const uint8_t *top=uv_at(s,0),*bottom=s->h>4?uv_at(s,4):NULL;
    if(top)smooth_tint(out[0],COLOR_GROUPS,above,top,bottom);
    if(bottom){
        strip_t *look;
        if(s->y+s->h<LCD_HEIGHT&&xQueuePeek(pending,&look,0)==pdTRUE&&
           look->view==s->view&&look->frame==s->frame&&look->y==s->y+s->h&&
           (look->valid&15u))below=uv_at(look,0);
        smooth_tint(out[1],COLOR_GROUPS,top,bottom,below);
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
            if(version==view&&next&&next<LCD_HEIGHT)gap(LCD_HEIGHT,NULL,NULL,0,elapsed);
            version=view;frame=s->frame;next=0;contiguous=true;
        }
        if(s->y>next){
            unsigned first=__builtin_ctz((unsigned)s->valid);
            gap(s->y,s->gray+first*p->source,uv_at(s,first),first,elapsed);
        }
        if(s->valid!=((1u<<s->h)-1))repair_strip(s,p);
        uint8_t filtered[2][COLOR_GROUPS];
        const bool smooth=s->colored&&!(version&(STREAM_TEST|STREAM_GRAY|STREAM_WIDE|STREAM_USB|STREAM_RECORD));
        if(smooth)panel_colors(s,filtered);
        memcpy(edge,s->gray+(s->h-1)*p->source,p->source);
        const uint8_t *last_uv=uv_at(s,s->h-1);
        edge_has_uv=last_uv!=NULL;
        if(last_uv)memcpy(edge_uv,last_uv,COLOR_GROUPS);
        uint16_t *buf=tile[which];
        for(unsigned i=0;i<s->h;i++){
            const uint8_t *tint=uv_at(s,i);
            if(tint&&smooth)tint=filtered[i/4];
            video_row(buf+i*s->w,p,s->gray+i*p->source,tint);
        }
        submit(s->y,s->h,elapsed);
        if((version&(STREAM_RECORD|STREAM_USB))&&s->h==BATCH&&
           !clip_feed(frame,s->y,s->gray,&s->tint[0][0],s->colored,stamp()))io_error=true;
    }
    release(s);
}

static vc_tracker_t tracker;
static lcd_layout_t layout;


static void produce(uint32_t mode)
{
    static uint32_t frame;
    static lcd_detail_t detail;
    const bool direct=!(mode&(STREAM_WIDE|STREAM_RECORD|STREAM_USB|STREAM_TEST|STREAM_MUTE));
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
    bool started=false,field_color=false;
    int rescue_at=-1,last_y=-1;
    rested=esp_timer_get_time();
    while(mode==view && epoch==s_control_epoch){
        const int line=vc_next_line(t);
        if(line>=0){
            if(field!=t->field){
                flush(&batch);
                if(p)stats.missed+=VIEW_HEIGHT-rows;
                field=t->field;
                detail.top=detail.hole=-1;
                rescue_at=last_y=-1;
                field_color=false;
                rows=0;
                p=NULL;
                unsigned backlog=BUFFERS-uxQueueMessagesWaiting(spare);
                bool due=field_due(field,previous,started,wide,backlog);
                // USB compression touches only the reserved tails of the
                // 4:3 strips. Keep capturing while a short USB flush finishes.
                // SD writes have no such latency bound.
                if(mode&STREAM_RECORD)due=due&&!backlog;
                unsigned height=vc_height(t);
                if(due&&field_start_ok((unsigned)line,height,wide)){
                    started=true;
                    previous=field;
                    if(layout.height!=height||layout.source!=(wide?320:240)){
                        if(!layout_make(&layout,height,wide))break;
                    }
                    p=&layout;
                    frame++;
                    stats.attempts++;
                }else if(started&&field-previous>=2u)stats.deferred++;
            }
            int y=p&&line<p->height?p->row[line]:-1;
            // After a late row the next source line may be unused by the
            // scaler. Prefer that neighbor to a duplicate or a blank.
            bool retry=p&&line==rescue_at&&line>0&&line<p->height;
            if(retry)y=p->row[line-1];
            rescue_at=-1;
            if(direct&&p&&t->std==VC_STD_NTSC&&y<0)detail_skip(&detail,line,t->at);
            if(y>=0&&y<=last_y){stats.stale++;y=-1;}
            if(y>=0){
                if(batch&&y>=batch->y+batch->h)flush(&batch);
                if(!batch&&xQueueReceive(spare,&batch,0)==pdTRUE){
                    batch->x=p->x;batch->w=p->width;batch->y=(y/BATCH)*BATCH;
                    batch->h=VIEW_HEIGHT-batch->y<BATCH?VIEW_HEIGHT-batch->y:BATCH;
                    batch->view=mode;batch->frame=frame;
                    batch->valid=batch->colored=0;
                }
                if(batch&&y<batch->y){
                    // A tracker resync can revisit an earlier row. Never index backwards.
                    stats.stale++;
                }else if(!batch){
                    stats.full++;
                }else{
                    unsigned i=y-batch->y;
                    uint8_t *gray=batch->gray+i*p->source,*color=batch->tint[i/4];
                    if(!vc_row_fits(t,t->at)||vc_demod_row(t,t->at,p->source,false,gray)!=0){
                        stats.stale++;
                        if(!retry&&line+1<p->height&&p->row[line+1]<0)rescue_at=line+1;
                    }else{
                        last_y=y;
                        unsigned cell=1<<(i/4);
                        if(!(mode&STREAM_GRAY)&&t->std==VC_STD_NTSC&&
                           try_color_row(i,batch->valid,batch->colored,field_color)){
                            if(vc_color_line(t,t->at,color)){
                                batch->colored|=cell;
                                field_color=true;
                                stats.color++;
                            }
                        }
                        if(!retry&&direct&&t->std==VC_STD_NTSC)detail_apply(&detail,t,p,line,gray);
                        if(test){
                            demo_row(gray,color,p->source,y,frame);
                            if(!(mode&STREAM_GRAY))batch->colored|=cell;
                        }
                        batch->valid|=1<<i;
                        rows++;
                    }
                    if(i+1==batch->h&&rescue_at<0)flush(&batch);
                }
            }
        }
        if(line==VC_ERR_OVERRUN)stats.overruns++;
        rest(t,&src,line,&slept,(!(mode&(STREAM_RECORD|STREAM_USB))&&!wide)||p!=NULL);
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

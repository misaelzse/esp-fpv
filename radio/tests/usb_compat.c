/* Compare identical B2/BA2 conversations against the production parsers.
 * The only inputs are generated bench controls and invented receiver replies.
 */
#include <assert.h>
#include <stdio.h>
#include <inttypes.h>
#include "bench_protocol.h"
#include "bench8266.h"

static const uint8_t profile[]={0x12,0x34,0x56,0x79};
static void response(int64_t now, bench_state_t *c3) {
    uint8_t p[8]={3,1,52,128,92,4,0,0};
    unsigned c=((profile[2]<<8|profile[3])^3)&0x3fff;
    for(int i=0; i<7; i++) {
        c^=p[i]<<6;
        for(int b=0;b<8;b++) c=((c<<1)^((c&8192)?0x2e57:0))&0x3fff;
    }
    p[0]|=c>>8<<2;
    p[7]=c;
    char report[100];
    assert(bench_accept(&c3->tlm,profile,p,now)==BENCH_LINK);
    assert(tx_reply(p,now,report));
    fputs(report,stdout);
}

int main(void) {
    bench_state_t c3={.request=bench_idle};
    tx_reset(profile,0);
    char line[96],a[64],b[64];
    int64_t now;
    int frames=0;
    while(scanf("%" SCNd64 " %95[^\n]",&now,line)==2) {
        if (frames) response(now,&c3);
        bench_watch(&c3,now,false);
        bool x=bench_line(&c3,line,now),y=tx_input(line,now,b);
        assert(x==y && !c3.holding && !c3.armed_request);
        if(!x) {
            assert(c3.stopped && !tx_started());
            printf("BEND %d 0 0 0 0\n",frames);
            tx_finish();
            return 0;
        }
        bench_ack(&c3,now,a);
        assert(!strcmp(a,b));
        fputs(b,stdout);
        frames++;
    }
    return 1;
}

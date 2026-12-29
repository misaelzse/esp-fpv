#include <assert.h>
#include <stdio.h>
#include "bench_protocol.h"

static const uint8_t uid[] = {0x12,0x34,0x56,0x79};
static const int64_t T = 10000000;

/* Independent forward CRC fixture for telemetry from the simulated receiver. */
static void packet(uint8_t p[8]) {
    unsigned crc = ((uid[2] << 8 | uid[3]) ^ 3) & 0x3fff;
    p[0] = 3;
    for (unsigned j=0; j<7; j++) {
        crc ^= p[j]<<6;
        for (unsigned k=0;k<8;k++) crc = ((crc<<1) ^ ((crc & 8192) ? 0x2e57 : 0)) & 0x3fff;
    }
    p[0] |= crc>>8<<2;
    p[7] = crc;
}
static void battery(bench_telemetry_t *t, unsigned v, bool valid) {
    uint8_t b[15] = {0xea,10,8,0,v,0,12,1,2,3,60};
    b[11] = bench_crc8(b+2,9) ^ !valid;
    for (int j=0;j<3;j++) {
        uint8_t f[8] = {3,2 + (((j+1)%3)<<2)};
        memcpy(f+2, b+5*j, 5);
        packet(f);
        assert(bench_accept(t,uid,f,T)==((valid && j==2)?BENCH_BATTERY:BENCH_DATA));
        assert(t->confirm == ((t->data_count%2)==1));
    }
}
static bench_state_t live(void) {
    bench_state_t b = {.last_usb = T-400000};
    uint8_t p[8] = {3,1,54,128,83,249,0,0};
    packet(p);
    assert(bench_accept(&b.tlm, uid, p,T-200000)==BENCH_LINK);
    assert(!bench_live(&b.tlm,T));
    p[2] ^= 1;
    assert(!bench_accept(&b.tlm,uid,p,T));
    p[2] ^= 1;
    assert(bench_accept(&b.tlm,uid,p,T)==BENCH_LINK);
    assert(bench_live(&b.tlm,T) && b.tlm.snr == -7 && b.tlm.rssi1 == 54 && b.tlm.lq == 83);
    assert(!bench_live(&b.tlm,T+BENCH_LINK_US));
    battery(&b.tlm, 0, false);
    assert(!b.tlm.battery_at);
    battery(&b.tlm, 0, true);
    assert(b.tlm.mah == 66051 && b.tlm.deciamps == 12 && b.tlm.percent == 60);
    assert(bench_line(&b,"B2 00001 1500 1500 1500 1000 0 0",T-400000));
    assert(bench_input(&b,2,bench_idle,T-200000));
    bench_watch(&b,T,false);
    assert(b.had_link && !b.stopped);
    assert(!bench_ready(&b,T));
    battery(&b.tlm,0,true);
    assert(!bench_ready(&b,T)); /* no FC mode yet */
    memcpy(b.tlm.mode,"ANGL*",6);
    b.tlm.mode_at=T;
    assert(bench_ready(&b,T));
    return b;
}
/* Times in these boundary tests deliberately use the protocol values instead of
 * the firmware macros so a timing change cannot silently update the test. */
static void expect_gate(const bench_state_t *b, int64_t now, const char *reason) {
    const char *gate = bench_gate(b,now);
    assert(gate && !strcmp(gate,reason));
}

static void neutral(const bench_state_t *b) {
    assert(!b->armed_request && !b->request.arm && bench_centered(b->request));
}

static void button(bench_state_t *b, int64_t now, bool held) {
    char line[48];
    snprintf(line,sizeof(line),"B2 %05u 1500 1500 1500 1000 0 %u",b->sequence+1,(unsigned)held);
    assert(bench_line(b,line,now));
    assert(!b->stopped && b->request.arm == b->armed_request);
}

/* Only the arrival time of the latest telemetry packet is advanced here.
 * Simulate the firmware watchdog running before each incoming control. */
static void countdown(bench_state_t *b, int64_t start) {
    for (int i=0;i<=6;i++) {
        int64_t now=start+i*100000;
        b->tlm.response_at=now;
        bench_watch(b,now,false);
        button(b,now,true);
        assert(b->holding && b->hold_since==start && !b->arm_since);
        neutral(b);
    }
}

static void hold_to_arm(bench_state_t *b) {
    countdown(b,T);
    /* Neither a frame at 699.999 ms nor a timer alone can raise AUX1. */
    button(b,T+699999,true);
    neutral(b);
    bench_watch(b,T+700000,false);
    neutral(b);
    button(b,T+700000,true);
    assert(b->holding && b->armed_request && b->arm_since==T+700000);
    assert(!b->arm_confirmed);
}

static void test_one_press(void) {
    bench_state_t tap=live();
    button(&tap,T,true);
    neutral(&tap);
    button(&tap,T+100000,false);
    neutral(&tap);
    assert(!tap.holding && !tap.await_disarm_since && !tap.cooldown_until);

    bench_state_t early=live();
    countdown(&early,T);
    button(&early,T+699999,false);
    assert(!early.holding && !early.await_disarm_since);
    neutral(&early);
    countdown(&early,T+700000);
    button(&early,T+1400000,true);
    assert(early.armed_request && early.arm_since==T+1400000);

    bench_state_t interrupted=live();
    button(&interrupted,T,true);
    bench_watch(&interrupted,T+189999,false);
    assert(interrupted.holding);
    neutral(&interrupted);
    bench_state_t on_input=interrupted;
    button(&on_input,T+190000,true);
    expect_gate(&on_input,T+190000,"slow");
    neutral(&on_input);
    bench_watch(&interrupted,T+190000,false);
    expect_gate(&interrupted,T+190000,"slow");
    assert(!interrupted.holding && !interrupted.stopped);
    neutral(&interrupted);
    bench_watch(&interrupted,T+279999,false);
    assert(!interrupted.stopped);
    bench_watch(&interrupted,T+280000,false);
    assert(interrupted.stopped);
    neutral(&interrupted);
    bench_watch(&interrupted,T+700000,false);
    neutral(&interrupted);
}

static void test_refusal(void) {
    /* A Betaflight veto before the first ARM frame is recoverable. Keep the
     * refusal latched even if the condition clears while the finger stays down. */
    bench_state_t b=live();
    memcpy(b.tlm.mode,"ANGL!",6);
    button(&b,T,true);
    expect_gate(&b,T,"mode");
    memcpy(b.tlm.mode,"ANGL*",6);
    for (int i=1;i<=8;i++) {
        int64_t now=T+i*100000;
        b.tlm.response_at=now;
        bench_watch(&b,now,false);
        button(&b,now,true);
        expect_gate(&b,now,"mode");
        assert(!b.holding);
        neutral(&b);
    }
    button(&b,T+810000,false);
    assert(bench_ready(&b,T+810000) && !b.await_disarm_since);
    button(&b,T+820000,true);
    assert(b.holding && b.hold_since==T+820000);
    neutral(&b);

    bench_state_t during=live();
    countdown(&during,T);
    during.tlm.disable_flags=128;
    during.tlm.status_at=T+650000;
    bench_watch(&during,T+650000,false);
    assert(!during.stopped && !during.holding && !during.await_disarm_since);
    expect_gate(&during,T+650000,"mode");
    neutral(&during);
    button(&during,T+700000,true);
    neutral(&during);

    /* If AUX1 has already been sent, even a short drop needs a new disarm
     * report. An ordinary refusal must not terminate a healthy session. */
    bench_state_t active=live();
    hold_to_arm(&active);
    const int64_t now=T+800000;
    memcpy(active.tlm.mode,"ANGL",5);
    active.tlm.mode_at=now;
    bench_watch(&active,now,false);
    assert(active.arm_confirmed && active.armed_request);
    for (int i=0;i<3;i++) {
        bench_state_t failed=active;
        if (i==0) memcpy(failed.tlm.mode,"ANGL*",6);
        if (i==1) bench_power(&failed.tlm,now+10000,2);
        if (i==2) failed.tlm.lq=59;
        bench_watch(&failed,now+10000,false);
        expect_gate(&failed,now+10000,i==0 ? "mode" : i==1 ? "power" : "link");
        neutral(&failed);
        assert(!failed.stopped && !failed.holding && failed.await_disarm_since==now+10000);
        button(&failed,now+20000,false);
        expect_gate(&failed,now+20000,"disarm");
    }
}

static void test_disarm(void) {
    /* A short request may end before the first armed report arrives. The
     * pre-press ANGL* cannot authorize movement, even after 600 ms. */
    bench_state_t b=live();
    hold_to_arm(&b);
    const int64_t released=T+800000;
    button(&b,released,false);
    neutral(&b);
    assert(b.await_disarm_since==released && b.cooldown_until==released+600000);
    /* A second press before disarm is refused and latched. A later
     * disarm and the cooldown expiring must not re-use that same press. */
    bench_state_t retry=b;
    button(&retry,released+100000,true);
    expect_gate(&retry,released+100000,"disarm");
    retry.tlm.mode_at=released+150000;
    for (int i=2;i<=10;i++) {
        int64_t now=released+i*100000;
        retry.tlm.response_at=retry.tlm.link_at=now;
        bench_watch(&retry,now,false);
        button(&retry,now,true);
        assert(!retry.await_disarm_since && !retry.holding);
        expect_gate(&retry,now,"disarm");
        neutral(&retry);
    }
    button(&retry,released+1050000,false);
    assert(bench_ready(&retry,released+1050000));
    bench_state_t fresh=b;
    fresh.tlm.mode_at=released+1;
    b.tlm.mode_at=released; /* simultaneous is not subsequent */
    for (int i=1;i<=6;i++) {
        int64_t now=released+100000*i;
        b.tlm.response_at=fresh.tlm.response_at=now;
        bench_watch(&b,now,false);
        button(&b,now,false);
        expect_gate(&b,now,"disarm");
        bench_watch(&fresh,now,false);
        button(&fresh,now,false);
        if (i<6) expect_gate(&fresh,now,"settle");
        else assert(bench_ready(&fresh,now));
        neutral(&fresh);
    }
    bench_controls_t move=bench_idle;
    move.pitch=1300;
    assert(bench_input(&fresh,fresh.sequence+1,move,released+650000));
    assert(!fresh.stopped && !fresh.armed_request && fresh.request.pitch==1300);
    bench_state_t blocked=b;
    blocked.tlm.lq=45;
    expect_gate(&blocked,released+650000,"disarm");
    assert(!bench_input(&blocked,blocked.sequence+1,move,released+650000) && blocked.stopped);
    neutral(&blocked);
    b.tlm.mode_at=released+680000;
    bench_watch(&b,released+700000,false);
    assert(bench_ready(&b,released+700000));
    button(&b,released+700000,true);
    assert(b.holding && !b.armed_request); /* a new 700 ms press is mandatory */
}

static void test_limits(void) {
    bench_state_t b=live();
    hold_to_arm(&b);
    const int64_t start=T+700000;
    for (int n=0;n<6;n++) {
        bench_state_t cut=b;
        if (n==0) bench_watch(&cut,start+10000,true); /* physical BOOT stop */
        if (n==1) bench_watch(&cut,start+280000,false);
        if (n==2) { cut.tlm.model_match=false; bench_watch(&cut,start+10000,false); }
        if (n==3) { memcpy(cut.tlm.mode,"!FS!",5); bench_watch(&cut,start+10000,false); }
        if (n==4) {
            button(&cut,start+100000,false);
            bench_controls_t throttle=bench_idle;
            throttle.throttle=1193;
            assert(!bench_input(&cut,cut.sequence+1,throttle,start+200000));
        }
        if (n==5) assert(!bench_line(&cut,"STOP",start+10000));
        assert(cut.stopped && !cut.holding);
        neutral(&cut);
    }
    bench_state_t loss=b;
    button(&loss,start+100000,true);
    bench_watch(&loss,loss.tlm.response_at+349999,false);
    assert(loss.armed_request);
    bench_watch(&loss,loss.tlm.response_at+350000,false);
    assert(loss.stopped);
    neutral(&loss);

    bench_state_t slow=b;
    slow.tlm.response_at=start;
    bench_watch(&slow,start+189999,false);
    assert(slow.armed_request);
    bench_watch(&slow,start+190000,false);
    assert(!slow.stopped && slow.await_disarm_since);
    expect_gate(&slow,start+190000,"slow");
    neutral(&slow);

    memcpy(b.tlm.mode,"ANGL",5);
    for (int i=1;i<=19;i++) {
        int64_t now=start+100000*i;
        b.tlm.response_at=b.tlm.link_at=b.tlm.battery_at=b.tlm.mode_at=now;
        bench_watch(&b,now,false);
        button(&b,now,true);
        assert(b.arm_confirmed && b.armed_request && b.arm_since==start);
    }
    bench_watch(&b,start+1999999,false);
    assert(b.armed_request);
    bench_state_t limit=b;
    button(&limit,start+2000000,true);
    neutral(&limit);
    expect_gate(&limit,start+2000000,"limit");
    bench_watch(&b,start+2000000,false);
    assert(!b.stopped && b.await_disarm_since==start+2000000);
    expect_gate(&b,start+2000000,"limit");
    button(&b,start+2000000,true);
    neutral(&b);
    button(&b,start+2100000,false);
    expect_gate(&b,start+2100000,"disarm");
}

int main(void) {
    uint16_t sticks[4] = {512,512,0,512};
    uint16_t channels[ELRS_CHANNELS] = {0};
    uint8_t p[8];
    for (unsigned n=0;n<256;n++) {
        elrs_bench_sync(uid,n%240,n,p);
        assert(p[3]==0x68 && elrs_check(p,uid,4)==0);
        elrs_bench_sticks(uid,n,sticks,false,true,true,p);
        assert(elrs_check(p,uid,4)==(int)(n%4)+1);
        elrs_channels(p,n,16,false,channels);
        assert(channels[4]==1000 && channels[5]>=1490 && channels[5]<=1510);
        elrs_bench_sticks(uid,n,sticks,true,false,false,p);
        assert((p[6]&128) && elrs_check(p,uid,4)==(int)(n%4)+1);
        for (unsigned i=0;i<4;i++) {
            sticks[i]++;
            elrs_bench_sticks(uid,n,sticks,true,false,true,p);
            assert(!(p[6]&128));
            sticks[i]--;
        }
    }
    /* Dropping a periodic LINK while four valid DATA chunks continue is
     * normal. Losing the RF return entirely must still cut the session. */
    bench_state_t gap=live();
    gap.last_usb=T;
    for (int i=1;i<=11;i++) {
        uint8_t frame[8] = {3,6,0xc8,8,0x1e,0,0,0};
        packet(frame);
        int64_t time = T+100000*i;
        assert(bench_accept(&gap.tlm,uid,frame,time)==BENCH_DATA);
        assert(bench_live(&gap.tlm,time));
        bench_watch(&gap,time,false);
        assert(!gap.stopped);
        assert(bench_input(&gap,3+i-1,bench_idle,time));
    }
    assert(!bench_live(&gap.tlm,T+1100000+BENCH_RESPONSE_US));
    const char *bad[] = {"", "B", "B2", "STOP", "B 00003 1500 1500 1500 1000 0 1",
        "B2 00003 1500 1500 1500 1000 0 2", "B2 00003 1500 1500 1500 1001 0 1",
        "B2 00003 1500 1500 1500 1000 1 1", "B2 00003 1500 1500 1500 1000 2 0",
        "B2 00003 1500 1500 1500 1000 0 0x", "B2 00002 1500 1500 1500 1000 0 0",
        "B2 00003 1299 1500 1500 1000 0 0", "B2 00003 1500 1500 1500 1194 0 0"};
    for (unsigned i=0;i<sizeof(bad)/sizeof(*bad);i++) {
        bench_state_t b=live();
        assert(!bench_line(&b,bad[i],T) && b.stopped && !b.armed_request && bench_centered(b.request));
        assert(!bench_input(&b,3,bench_idle,T));
    }
    for (int v = 0; v <= 85; v++) {
        bench_state_t sample=live();
        battery(&sample.tlm,v,true);
        battery(&sample.tlm,v,true);
        const bool permitted = v <= 5 || (v >= 35 && v <= 44);
        assert(bench_ready(&sample,T) == permitted);
        memcpy(sample.tlm.mode,"ANGL!",6);
        assert(!bench_ready(&sample,T));
        memcpy(sample.tlm.mode,"ANGL*",6);
        sample.tlm.mode_at=T-BENCH_MODE_US;
        assert(!bench_ready(&sample,T));
    }
    bench_state_t cell=live();
    battery(&cell.tlm,38,true);
    assert(!bench_ready(&cell,T)); /* power change */
    battery(&cell.tlm,38,true);
    assert(bench_ready(&cell,T));
    hold_to_arm(&cell);
    test_one_press();
    test_refusal();
    test_disarm();
    test_limits();
    bench_state_t gate = live();
    assert(!bench_query(&gate,T+82000));
    gate.tlm.links=4;
    assert(!bench_query(&gate,T+82000));
    memcpy(gate.tlm.mode,"ANGL!",6);
    assert(bench_query(&gate,T+82000) && gate.tlm.query_status);
    gate.tlm.request_waiting=true;
    memcpy(gate.tlm.mode,"ANGL*",6);
    assert(bench_query(&gate,T+82000) && gate.tlm.query_status);
    gate.request.throttle++;
    assert(!bench_query(&gate,T+82000));
    gate.request=bench_idle;
    gate.holding=true;
    assert(!bench_query(&gate,T+82000));
    gate.armed_request=true;
    assert(!bench_query(&gate,T+82000));
    bench_state_t b = {.last_usb = T};
    assert(!bench_line(&b,"B2 00001 1500 1500 1500 1000 0 1",T));
    b = (bench_state_t){.last_usb = T};
    assert(bench_input(&b,1,bench_idle,T));
    assert(!bench_line(&b,"B2 00002 1500 1500 1500 1060 0 0",T+100000));
    for (unsigned seq=0; seq<16; seq++) {
        uint8_t q[10];
        for (int j=0; j<2; j++) {
            elrs_battery_request(uid, j, seq, p);
            assert((p[0]&3) == 1 && p[1] == 1-j && elrs_check(p,uid,4) == 0);
            memcpy(q+j*5,p+2,5);
        }
        assert(q[0]==0xc8 && q[1]==7 && q[2]==0x7a && q[3]==0xc8 && q[4]==0xea &&
               q[5]==(0x30|seq) && q[6]==0 && q[7]==130 && !bench_crc8(q+2,7) && q[9]==0);
        for (int j=0; j<2; j++) {
            elrs_status_request(uid, j, seq, p);
            assert((p[0]&3) == 1 && p[1] == 1-j && elrs_check(p,uid,4) == 0);
            memcpy(q+j*5,p+2,5);
        }
        assert(q[0]==0xc8 && q[1]==7 && q[2]==0x7a && q[3]==0xc8 && q[4]==0xea &&
               q[5]==(0x30|seq) && q[6]==0 && q[7]==101 && !bench_crc8(q+2,7) && q[9]==0);
    }
    bench_telemetry_t t={0};
    uint8_t reply[20] = {0xc8,18,0x7b,0xea,0xc8,0x32,11,130,1,0,0,41,23,0,91,0,0,154,1};
    reply[19] = bench_crc8(reply+2,17);
    for (int i=0; i<4;i++) {
        p[1] = 2 + ((i+1)%4)*4;
        memcpy(p+2,reply+i*5,5);
        packet(p);
        assert(bench_accept(&t, uid, p, T) == (i==3?BENCH_BATTERY:BENCH_DATA));
    }
    assert(t.from_msp && t.batteries==1 && t.centivolts==410 && t.cells==1 && t.centiamps==91 && t.mah==23);
    for (unsigned extra=0; extra<16; extra++) {
        uint8_t msg[55]={0xea,0,0x7b,0xea,0xc8,0x31,0,101};
        const unsigned size=36+extra, pos=24+extra, parts=(size+4)/5;
        msg[1]=size-2;
        msg[6]=size-9;
        msg[23]=extra;
        msg[pos]=30;
        msg[pos+1]=128;
        msg[pos+2]=16;
        msg[pos+4]=32;
        msg[pos+6]=47;
        msg[19]=23;
        msg[size-1]=bench_crc8(msg+2,size-3);
        const int64_t stamp=T+1+extra;
        for (unsigned i=0;i<parts;i++) {
            p[1]=2+4*((i+1)%parts);
            memcpy(p+2,msg+5*i,5);
            packet(p);
            assert(bench_accept(&t,uid,p,stamp)==(i+1==parts?BENCH_STATUS:BENCH_DATA));
        }
        assert(t.status_at==stamp && t.disable_count==30 && t.disable_flags==0x20001080u);
        assert(t.celsius==47 && t.load_percent==23);
        assert(t.centivolts==410 && t.batteries==1);
        for (int bad=0;bad<5;bad++) {
            memcpy(t.bytes,msg,size);
            t.offset=size;
            if (bad==0) t.bytes[pos]=0;
            if (bad==1) t.bytes[pos]=33;
            if (bad==2) t.bytes[pos+4]=128;
            if (bad==3) t.bytes[6]--;
            t.bytes[size-1]=bench_crc8(t.bytes+2,size-3)^(bad==4);
            assert(!bench_crsf(&t,T+100) && t.status_at==stamp);
        }
        /* Without the temperature, as before version 1.46 of the interface, and with one that no processor has. */
        for (int old=0;old<2;old++) {
            const unsigned length=old?pos+6:size;
            memcpy(t.bytes,msg,size);
            if (old) t.bytes[1]=length-2, t.bytes[6]=length-9;
            else t.bytes[pos+7]=1;
            t.bytes[length-1]=bench_crc8(t.bytes+2,length-3);
            t.offset=length;
            assert(!bench_crsf(&t,stamp) && t.disable_count==30 && !t.celsius);
        }
        t.offset=0;
    }
    puts("ok");
}

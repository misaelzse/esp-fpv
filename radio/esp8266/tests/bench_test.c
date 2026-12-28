/* SPDX-License-Identifier: GPL-3.0-or-later
 * All data is synthetic. No port, RF registers, or physical transmitter. */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include "bench8266.h"
#include "bench_telemetry.h"
#include "tx_chirps.h"
#include "lora8266.h"
#define lora_find lora_find_c3
#include "lora_modulator.h"
#undef lora_find

static uint8_t id[4] = {0x12, 0x34, 0x56, 0x79};
static const char idle[] = "B2 00001 1500 1500 1500 1000 0 0";
static char ack[64], data[100];
static uint32_t iq[4096];

/* Independent forward CRC for a simulated receiver, like the C3 fixtures. */
static void seal(uint8_t p[8]) {
    unsigned crc = ((id[2] << 8 | id[3]) ^ 3) & 0x3fff;
    p[0] = 3;
    for (unsigned j=0; j<7; j++) {
        crc ^= p[j]<<6;
        for (unsigned k=0;k<8;k++) crc=((crc<<1)^((crc&8192)?0x2e57:0))&0x3fff;
    }
    p[0] |= crc>>8<<2;
    p[7] = crc;
}
static void link_at(int64_t t, bool match) {
    uint8_t p[] = {3,1,54,match ? 128 : 0,83,249,0,0};
    seal(p);
    assert(tx_reply(p, t, data));
    assert(strstr(data, match ? " 54 0 83 -7 1\n" : " 54 0 83 -7 0\n"));
}
static void start(void) {
    bench_slot_t slot;
    tx_reset(id, 0);
    assert(!tx_started() && !tx_slot(0,1,&slot));
    assert(tx_input(idle, 10, ack) && tx_started());
    assert(!strcmp(ack,"BA2 1 0 0 0 link 0\n"));
}
static void stop_cases(void) {
    static const char *bad[] = {
        "B2 00001 1500 1500 1500 1000 0 1",
        "B2 00001 1500 1500 1500 1000 1 0",
        "B2 00001 1500 1500 1500 1100 0 0",
        "B2 00002 1500 1500 1500 1000 0 0", "", "STOP", "ID?", "B2 01 0"
    };
    for (size_t i=0; i<sizeof(bad)/sizeof(*bad); ++i) {
        tx_reset(id, 0);
        assert(!tx_input(bad[i], 10, ack));
        assert(!tx_input(idle,20,ack) && !tx_started());
    }
    start();
    assert(tx_poll(280009, false) && !tx_poll(280010, false));
    start();
    assert(!tx_poll(11, true) && !tx_started());
    start();
    assert(!tx_input(idle, 20, ack));
    start();
    assert(!tx_input("B2 00002 1700 1300 1500 1000 0 0", 80, ack));
    start();
    link_at(100, true);
    link_at(64000, true);
    assert(!tx_input("B2 00002 1500 1500 1500 1000 0 1", 70000, ack));
    assert(!tx_started());
    start();
    link_at(100, false);
    assert(!tx_started());
    start();
    link_at(100,true);
    link_at(64000,true);
    assert(tx_input("B2 00002 1500 1500 1500 1000 0 0", 200000, ack));
    assert(tx_poll(64000+BENCH_RESPONSE_US-1,false));
    assert(!tx_poll(64000+BENCH_RESPONSE_US,false));
    start();
    assert(!tx_poll(9, false));
    start();
    for (unsigned n=2; n<=3000; n++) {
        char b[48];
        snprintf(b,sizeof(b),"B2 %05u 1500 1500 1500 1000 0 0",n);
        assert(tx_input(b, (n-1)*200000, ack));
    }
    assert(!tx_poll(600000000, false));
    tx_finish();
}
static void packets(void) {
    uint8_t hops[ELRS_HOPS];
    unsigned replies=0, syncs=0, controls=0, pos=0, seq=1;
    uint16_t us[ELRS_CHANNELS]={0};
    start();
    elrs_hop_sequence(id,hops);
    for (unsigned i=0; i<1920; i++) {
        int64_t t=10+4000*i;
        if (i && !(i%10)) {
            char b[48];
            snprintf(b,sizeof(b),"B2 %05u %s",++seq, replies>=2 ?
                "1700 1300 1413 1193 1 0" : "1500 1500 1500 1000 0 0");
            assert(tx_input(b,t,ack));
            pos = replies>=2;
            if (pos) assert(strstr(ack," 1 0 0 "));
        }
        bench_slot_t s;
        assert(tx_slot(i,t,&s));
        assert(s.channel == hops[i/4%ELRS_HOPS] && s.channel < 80);
        assert(s.receive == (i && i%16==0));
        if (s.receive) {
            if (s.channel!=ELRS_SYNC_CHANNEL) {
                link_at(t,true);
                ++replies;
            }
            continue;
        }
        assert(s.sync == (i%320==1));
        uint8_t g[22];
        for (int k=0;k<22;k++) g[k]=(s.symbols[21+k]+63)%64;
        lora_pkt_t p = {0};
        lora_bits(g,22,&p);
        assert(p.fixed==0 && p.par_ok==64);
        int check=elrs_check(p.p,id,4);
        if (s.sync) {
            assert(check==0 && (p.p[0]&3)==2 && p.p[1]==i/4%240 && p.p[2]==(uint8_t)i);
            ++syncs;
        } else if ((p.p[0]&3)==0) {
            assert(check==(int)(i%4+1));
            elrs_channels(p.p,(uint8_t)i,16,false,us);
            assert(us[4]==1000 && !(p.p[6]&128));
            assert(abs(us[0]-(pos?1700:1500))<=2 && abs(us[1]-(pos?1300:1500))<=2);
            assert(abs(us[2]-(pos?1193:988))<=2 && abs(us[3]-(pos?1413:1500))<=2);
            ++controls;
        } else assert(check==0 && (p.p[0]&3)==1 && i%16==10);
        tx_result(true);
    }
    assert(syncs==6 && controls>1650 && replies>100 && us[5]==1503);
    tx_finish();
}

/* Integrate the actual quantised frequency table into 1.25 MS/s IQ. Each
 * table entry occupies 8/13 us, so the sample spacing is 1.3 entries.
 * This is a loopback check of the PHY calculation, not evidence of RF. */
static void synth(const uint8_t plan[43], bool mirror, int offset) {
    uint8_t up[UPD], down[UPD];
    bench_chirps(mirror,up,down);
    assert(up[0]!=up[UPD-1]);
    int sum=0;
    for (int j=0; j<UPD; j++) {
        assert(up[j]>=10 && up[j]<=22 && up[j]+down[j]==2*KC);
        sum+=up[j]-KC;
    }
    assert(!sum);
    memset(iq,0,sizeof(iq));
    const double tau=6.283185307179586;
    int step=0;
    double phase=.25;
    // Emit ten substeps per table entry and one sample per 13 substeps.
    for (int n=0;n<43;n++) {
        int c=plan[n], len=c==65?UPD/4:UPD;
        for (int k=0;k<len;k++) {
            int val=(c>=64?down[k]:up[(k+2*c)%UPD])-KC;
            for (int j=0;j<10;j++,step++) {
                if (!(step%13)) {
                    int sample=step/13+offset;
                    if (sample>=0 && sample<4096)
                        iq[sample]=(uint32_t)(int)lrint(118*cos(phase))<<16 | ((uint32_t)(int)lrint(118*sin(phase))&65535u);
                }
                phase += tau*val/208.;
            }
        }
    }
    L_buf=iq;
    L_n=4096;
    L_mirror=mirror;
}
static void loopback(void) {
    start();
    bench_slot_t s;
    assert(tx_slot(1,4010,&s));
    bool mirror=!(id[3]&1);
    synth(s.symbols,mirror,0);
    int32_t mark=0;
    lora_pkt_t p={0};
    assert(lora_find(&mark,&p) && elrs_check(p.p,id,4)==0 && (p.p[0]&3)==2);
    uint8_t response[]={3,1,54,128,83,249,0,0};
    seal(response);
    lora_payload_symbols(response, s.symbols+21);
    const int delays[]={-312,-151,0,35};
    for (unsigned n=0;n<4;n++) {
        synth(s.symbols,mirror,(delays[n]-100)*5/4);
        mark=0;
        assert(lora_find(&mark,&p) && p.fixed<=6 && !memcmp(p.p,response,8));
        assert(tx_reply(p.p,(n+1)*64000,data) && strstr(data," 54 0 83 -7 1\n"));
        p.p[5]^=1;
        assert(!tx_reply(p.p,(n+1)*64000+1,data));
    }
    tx_finish();
}
int main(void) {
    stop_cases();
    for (unsigned i=0;i<2;i++,id[3]^=1) { packets(); loopback(); }
    puts("OK ESP8266 checks, 3840 slots, both IQ polarities and 8 return windows");
    return 0;
}

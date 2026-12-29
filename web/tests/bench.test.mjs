import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bench,controlLine,neutral,flightStatus} from '../radio/bench.mjs';
import {axis} from '../radio/sticks.mjs';
import {Transmitter} from '../radio/transmitter.mjs';

const idle='B2 00001 1500 1500 1500 1000 0 0\n';
function connected() {
  const b=new Bench(0);
  assert.equal(b.step(0),idle);
  b.line('BL 1 52 0 91 4 1',2);
  b.line('BA2 1 0 0 0 link 0',5);
  assert.ok(!b.moving);
  b.step(40);
  b.line('BL 2 52 0 90 4 1',45);
  b.line('BA2 2 1 0 0 center 0',46);
  assert.equal(b.moving,true);
  return b;
}
test('Angle and Horizon use Android response values',() => {
  assert.equal(axis(.5,false),1570);
  assert.equal(axis(.5,true),1592);
  assert.equal(axis(1,false),1700);
  assert.equal(axis(-1,true),1300);
  assert.equal(axis(NaN,true),1500);
});
test('no control line can request arming or start with displaced inputs',() => {
  assert.equal(controlLine(1,neutral),idle);
  for (const diff of [{arm:true},{throttle:1001},{yaw:1501},{pitch:1499},{roll:1400},{horizon:true}])
    assert.throws(() => controlLine(1,{...neutral,...diff}));
  for (const diff of [{arm:1},{horizon:1},{roll:1701},{pitch:1299},{yaw:NaN},{yaw:1500.1},{throttle:1194}])
    assert.throws(() => controlLine(2,{...neutral,...diff}));
  for (const n of [0,-1,100000,1.3]) assert.throws(() => controlLine(n,neutral));
});
test('a USB acknowledgement alone cannot enable the sticks',() => {
  const b=new Bench(0);
  b.demand.roll=1700;
  assert.equal(b.step(0),idle);
  b.line('BA2 1 1 0 0 ready 0',3);
  assert.equal(b.step(40),idle.replace('00001','00002'));
  assert.equal(b.moving,false);
  b.line('BL 1 42 0 94 0 1',50);
  b.line('BA2 2 1 0 0 center 0',51);
  assert.equal(b.moving,false);
  b.step(80);
  b.line('BL 2 42 0 94 0 1',83);
  b.line('BA2 3 1 0 0 ready 0',84);
  assert.equal(b.step(120),'B2 00004 1700 1500 1500 1000 0 0\n');
});
test('only one outstanding command and bounded search and USB latencies',() => {
  const b=new Bench(0);
  assert.equal(b.step(0),idle);
  for (let n=10;n<=180;n+=10) assert.equal(b.step(n),undefined);
  assert.equal(b.reason,'timeout');
  const c=connected();
  assert.equal(c.step(222),undefined);
  assert.equal(c.reason,'paused');
  const d=new Bench(0);
  assert.equal(d.view(0).searchSeconds,60);
  for(let i=0;i<1500;i++) {
    assert.match(d.step(i*40),/^B2 \d{5} 1500 1500 1500 1000 0 0\n$/);
    d.line('BA2 '+(i+1)+' 0 0 0 link 0',i*40+1);
  }
  assert.equal(d.view(59999).searchSeconds,1);
  assert.equal(d.step(60000),undefined);
  assert.equal(d.reason,'notFound');
});
test('mode feedback requires a fresh report after sending, and attitude comes only from BI',()=>{
  const b=connected();
  b.line('BF ANGL*',47);
  assert.equal(b.view(48).confirmation,'requested');
  b.step(80);
  assert.equal(b.view(81).confirmation,'requested');
  b.line('BA2 3 1 0 0 center 0',82);
  b.line('BF ANGL*',83);
  assert.equal(b.view(84).confirmation,'confirmed');
  assert.equal(b.view(84).attitude,null);
  b.line('BI -5236 7854 0',85);
  assert.deepEqual(b.view(86).attitude.map(Math.round),[-30,45,0]);
  assert.equal(b.view(885).attitude,null);
  b.demand.horizon=true;
  assert.equal(b.view(86).confirmation,'requested');
  b.step(120);b.line('BA2 4 1 0 0 center 0',122);
  b.line('BF ANGL!',123);
  assert.equal(b.view(124).confirmation,'requested');
  assert.equal(b.view(1720).confirmation,'unconfirmed');
  b.line('BF HOR*',125);
  assert.equal(b.view(126).confirmation,'confirmed');
  b.stop('stopped');
  assert.equal(b.view(127).confirmation,'');
  assert.equal(b.view(127).attitude,null);
});
test('malformed and stale acknowledgements, arm, failsafe and wrong model stop immediately',() => {
  for (const line of ['BA2 2 1 0 0 ready 0','BA2 3 1 1 0 ready 50','BA2 3 1 0 1 ready 0',
      'BA2 3 1 0 0 ready 2','BA2 3 0 0 0 link 0','BA2 3 1 0 0 unknown 0','BL 3 48 0 90 2 0',
      'BL 3 48 0 0 2 1','BL 2 52 0 90 4 1','BR 1','BF ANGL','BF !FS!','BF HOR','BEND 10 2 0 0 1','BB -1 0 0 0','BI 36500 0 0']) {
    const b=connected();
    Object.assign(b.demand,{throttle:1100,horizon:true});
    b.step(80);
    b.line(line,85);
    assert.ok(b.reason,line);
    assert.deepEqual(b.demand,neutral);
    assert.equal(b.step(120),undefined);
  }
});
test('link and sensor clocks are independent',() => {
  const b=connected();
  b.line('BF ANGL*',47);
  b.line('BB 38 0 2 0',48);
  assert.equal(b.view(50).volts,3.8);
  b.line('BV 1 376 0 2',55);
  assert.equal(b.view(100).volts,3.76);
  assert.equal(b.view(100).mode,'ANGL*');
  assert.equal(b.view(1700).mode,'');
  assert.equal(b.view(2500).volts,null);
  for (let i=2;i<10;i++) {
    assert.ok(b.step(i*40));
    b.line('BA2 '+(i+1)+' 1 0 0 ready 0',i*40+5);
  }
  assert.equal(b.step(395),undefined);
  assert.equal(b.reason,'lost');
});
test('unknown USB devices and unrelated firmware cannot enter a session',async () => {
  const log=[];
  const device=new Transmitter(s=>log.push(s));
  const serial={requestPort:async () => ({
    getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),
    open:()=>{throw Error('no device should open');},
  })};
  await device.open(serial,'esp8266');
  assert.equal(log.at(-1),'wrong');
  assert.equal(device.session,null);
  device.start(true);
  assert.ok(!device.active);
});

test('link, power, individual sources and attitude have distinct expiries',()=>{
  const b=connected();
  b.line('BL 3 58 67 94 -3 1',49);
  b.line('BB 38 2 120 78',60);
  b.line('BV 1 386 -15 121',70);
  let view=b.view(80);
  assert.deepEqual([view.rssi1,view.rssi2,view.snr,view.quality],[-58,-67,-3,94]);
  assert.deepEqual([view.volts,view.amps,view.mah,view.percent,view.cells],[3.86,-0.15,121,78,1]);
  assert.ok(Math.abs(view.watts + 0.579)<1e-9);
  view=b.view(2461);
  assert.equal(view.volts,3.86);
  assert.equal(view.percent,null);
  assert.equal(view.quality,null);
  view=b.view(2471);
  for (const field of ['volts','amps','mah','cells','watts','rssi1','rssi2','snr']) assert.equal(view[field],null,field);
  b.line('BL 4 47 0 92 0 1',81);
  assert.equal(b.view(82).rssi2,null);
  assert.equal(b.view(82).snr,0);
  b.line('BB 38 0 0 255',83);
  assert.equal(b.view(83).percent,null);
});

test('only a fresh blocked report can name a known Betaflight reason',()=>{
  const b=connected();
  const status=now=>flightStatus(b.view(now),(es,en)=>en);
  b.line('BS 30 384',50);
  b.line('BF ANGL!',51);
  assert.equal(status(51),'Blocked · Throttle high · Tilted');
  assert.equal(status(1650),'Blocked');
  assert.equal(status(1651),'—');
  b.line('BS 29 384',52);
  assert.equal(status(53),'Blocked · MSP 0x180');
  b.line('BF ANGL*',55);
  assert.equal(status(55),'Disarmed · Ready');
  b.line('BF ANGL!',56);
  assert.equal(status(56),'Blocked');
  b.line('BF ANGL?',57);
  assert.equal(status(58),'Waiting for GPS');
  b.line('BF ANGL',59);
  assert.equal(b.reason,'unsafe');
  assert.equal(status(60),'—');
});

test('BT has its own lifetime, is optional, never confirms a stick or keeps the session alive',()=>{
  const b=connected(), last=b.replyAt;
  b.step(80);
  assert.equal(b.view(82).temperature,null);
  b.line('BT 47 18',86);
  assert.equal(b.view(87).temperature,47);
  assert.equal(b.view(87).load,18);
  for (const line of ['BT 0 0','BT 5 101','BT -1 4','BT 151 0','BT 18 19 20','BT NaN 34']) b.line(line,89);
  assert.equal(b.reason,null);
  assert.equal(b.view(20085).temperature,47);
  assert.equal(b.view(20086).load,null);
  assert.equal(b.replyAt,last);
  assert(b.waiting);
  assert.equal(b.step(160),undefined); // on-time poll, reply still missing
  b.line('BT 56 25',255);
  b.line('BT 56 25',260);
  assert.equal(b.reason,'timeout');
  assert.equal(b.view(261).temperature,null);
});
